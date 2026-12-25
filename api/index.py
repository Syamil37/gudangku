from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("GUDANGKU_DB", "/tmp/gudangku.db")
ENABLE_DEMO_MODE = os.environ.get("ENABLE_DEMO_MODE", "1").strip().lower() in (
    "1",
    "true",
    "yes",
    "on",
)
SESSION_TTL_HOURS = int(os.environ.get("SESSION_TTL_HOURS", "24"))
SESSION_SECRET = os.environ.get("SESSION_SECRET", "gudangku-serverless-hmac-key-v3")
PBKDF2_ITERATIONS = 100_000

DEFAULT_KATEGORI = ["Bahan Baku", "Produk Jadi", "Kemasan"]
DEFAULT_SATUAN = ["Pcs", "Kg", "Dus"]
DEMO_USERNAMES = ("nadia",)
USERNAME_RE = re.compile(r"^[a-zA-Z0-9_-]{3,32}$")

DB_LOCK = threading.RLock()


def utc_now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def make_password_hash(password, salt=None):
    """Hash password dengan PBKDF2-HMAC-SHA256 (100.000 iterasi) & salt acak per user."""
    if not salt:
        salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        str(password).encode("utf-8"),
        salt.encode("utf-8"),
        PBKDF2_ITERATIONS,
    ).hex()
    return salt, digest


def verify_password(password, salt, expected_hash):
    _, candidate = make_password_hash(password, salt)
    return hmac.compare_digest(candidate, str(expected_hash))


def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def muat_json_file(path_file, default_value):
    if not os.path.exists(path_file):
        return default_value
    try:
        with open(path_file, "r", encoding="utf-8") as f:
            return json.load(f)
    except (json.JSONDecodeError, OSError):
        return default_value


def bersihkan_daftar(arr, fallback):
    if not isinstance(arr, list):
        return list(fallback)
    hasil = []
    seen = set()
    for val in arr:
        teks = str(val).strip()
        if teks and teks.lower() not in seen:
            seen.add(teks.lower())
            hasil.append(teks)
    return hasil if hasil else list(fallback)


def row_to_item(row):
    return {
        "id": row["id"],
        "nama": row["nama"],
        "kategori": row["kategori"],
        "satuan": row["satuan"],
        "stok": row["stok"],
        "harga": row["harga"],
        "expiredDate": row["expired_date"] or "",
        "supplier": row["supplier"] or "",
        "prioritas": bool(row["prioritas"]),
    }


def row_to_log(row):
    return {
        "id": row["id"],
        "waktu": row["waktu"],
        "jenis": row["jenis"],
        "nama": row["nama"],
        "perubahan": row["perubahan"],
        "stokAkhir": row["stok_akhir"],
        "hargaSaatTransaksi": row["harga_saat_transaksi"],
        "operator": row["operator"],
        "keterangan": row["keterangan"],
    }


def get_settings_for_user(conn, user_row):
    row = conn.execute(
        "SELECT * FROM settings WHERE user_id = ?",
        (user_row["id"],),
    ).fetchone()
    if not row:
        return {
            "namaPengguna": user_row["nama_lengkap"],
            "namaUsaha": user_row["nama_usaha"],
            "batasMenipis": 5,
            "batasAman": 10,
            "kategoriList": list(DEFAULT_KATEGORI),
            "satuanList": list(DEFAULT_SATUAN),
        }
    try:
        kat = json.loads(row["kategori_list"])
    except (json.JSONDecodeError, TypeError):
        kat = list(DEFAULT_KATEGORI)
    try:
        sat = json.loads(row["satuan_list"])
    except (json.JSONDecodeError, TypeError):
        sat = list(DEFAULT_SATUAN)

    return {
        "namaPengguna": row["nama_pengguna"],
        "namaUsaha": row["nama_usaha"],
        "batasMenipis": row["batas_menipis"],
        "batasAman": row["batas_aman"],
        "kategoriList": bersihkan_daftar(kat, DEFAULT_KATEGORI),
        "satuanList": bersihkan_daftar(sat, DEFAULT_SATUAN),
    }


def user_to_public(conn, user_row):
    settings = get_settings_for_user(conn, user_row)
    return {
        "id": user_row["id"],
        "username": user_row["username"],
        "namaLengkap": settings["namaPengguna"],
        "namaUsaha": settings["namaUsaha"],
    }


def _b64url_encode(raw_bytes):
    return base64.urlsafe_b64encode(raw_bytes).decode("ascii").rstrip("=")


def _b64url_decode(teks):
    pad = "=" * ((4 - len(teks) % 4) % 4)
    return base64.urlsafe_b64decode((teks + pad).encode("ascii"))


def _sign_payload(payload_b64):
    sig = hmac.new(
        SESSION_SECRET.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return _b64url_encode(sig)


def verify_signed_token(token):
    """Memverifikasi stateless HMAC-SHA256 token dan mengembalikan dict payload atau None."""
    if not token or "." not in token:
        return None
    parts = token.split(".")
    if len(parts) != 2:
        return None
    payload_b64, sig_b64 = parts
    expected_sig = _sign_payload(payload_b64)
    if not hmac.compare_digest(sig_b64, expected_sig):
        return None
    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception:
        return None
    if not isinstance(payload, dict):
        return None
    if int(payload.get("exp", 0)) <= int(time.time()):
        return None
    if not str(payload.get("u", "")).strip():
        return None
    return payload


def create_session(conn, user_id):
    """Menerbitkan stateless HMAC-SHA256 token (valid di semua instance serverless Vercel)."""
    user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat(timespec="seconds")
    exp_ts = int(time.time()) + SESSION_TTL_HOURS * 3600
    expires_iso = (now + timedelta(hours=SESSION_TTL_HOURS)).isoformat(timespec="seconds")

    settings = get_settings_for_user(conn, user_row)
    payload = {
        "u": user_row["username"],
        "n": settings["namaPengguna"],
        "e": settings["namaUsaha"],
        "exp": exp_ts,
    }
    payload_b64 = _b64url_encode(
        json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    )
    token = f"{payload_b64}.{_sign_payload(payload_b64)}"

    conn.execute("DELETE FROM sessions WHERE expires_at <= ?", (now_iso,))
    conn.execute(
        "INSERT OR REPLACE INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
        (token, user_id, expires_iso, now_iso),
    )
    return token, expires_iso


def migrate_from_json_if_empty(conn):
    """Inisialisasi akun demo Nadia dari data_nadia.json jika tabel users masih kosong."""
    count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    if count > 0:
        return

    now_iso = utc_now_iso()
    password = os.environ.get("SEED_NADIA_PASSWORD", "nadia123")
    nama_pengguna = "Nadia Kusuma Putri"
    nama_usaha = "Kedai & Bakery Nadia"

    salt, pw_hash = make_password_hash(password)
    cur = conn.execute(
        """
        INSERT INTO users (username, password_hash, password_salt, nama_lengkap, nama_usaha, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        ("nadia", pw_hash, salt, nama_pengguna, nama_usaha, now_iso),
    )
    user_id = cur.lastrowid

    conn.execute(
        """
        INSERT INTO settings (user_id, nama_pengguna, nama_usaha, batas_menipis, batas_aman, kategori_list, satuan_list)
        VALUES (?, ?, ?, 5, 10, ?, ?)
        """,
        (
            user_id,
            nama_pengguna,
            nama_usaha,
            json.dumps(DEFAULT_KATEGORI, ensure_ascii=False),
            json.dumps(DEFAULT_SATUAN, ensure_ascii=False),
        ),
    )

    items = muat_json_file(os.path.join(BASE_DIR, "data_nadia.json"), [])
    if isinstance(items, list):
        for raw in items:
            if not isinstance(raw, dict):
                continue
            nama = str(raw.get("nama", "")).strip()
            if not nama:
                continue
            conn.execute(
                """
                INSERT INTO items (user_id, nama, kategori, satuan, stok, harga, expired_date, supplier, prioritas)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    nama,
                    str(raw.get("kategori", "Bahan Baku")).strip() or "Bahan Baku",
                    str(raw.get("satuan", "Pcs")).strip() or "Pcs",
                    max(0, int(raw.get("stok", 0))),
                    max(0, int(raw.get("harga", 0))),
                    str(raw.get("expiredDate", "")).strip(),
                    str(raw.get("supplier", "")).strip(),
                    1 if raw.get("prioritas") else 0,
                ),
            )


def init_db():
    """Membuat skema SQLite relasional dan seed akun demo bila database belum terisi."""
    with DB_LOCK:
        parent = os.path.dirname(DB_PATH)
        if parent and not os.path.exists(parent):
            os.makedirs(parent, exist_ok=True)
        conn = get_db()
        try:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    password_hash TEXT NOT NULL,
                    password_salt TEXT NOT NULL,
                    nama_lengkap TEXT NOT NULL,
                    nama_usaha TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    expires_at TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    nama TEXT NOT NULL,
                    kategori TEXT NOT NULL,
                    satuan TEXT NOT NULL,
                    stok INTEGER NOT NULL DEFAULT 0,
                    harga INTEGER NOT NULL DEFAULT 0,
                    expired_date TEXT NOT NULL DEFAULT '',
                    supplier TEXT NOT NULL DEFAULT '',
                    prioritas INTEGER NOT NULL DEFAULT 0,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_items_user_id ON items(user_id);

                CREATE TABLE IF NOT EXISTS logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    waktu TEXT NOT NULL,
                    jenis TEXT NOT NULL,
                    nama TEXT NOT NULL,
                    perubahan TEXT NOT NULL,
                    stok_akhir TEXT NOT NULL,
                    harga_saat_transaksi INTEGER NOT NULL DEFAULT 0,
                    operator TEXT NOT NULL DEFAULT '',
                    keterangan TEXT NOT NULL DEFAULT '',
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_logs_user_id ON logs(user_id, id DESC);

                CREATE TABLE IF NOT EXISTS settings (
                    user_id INTEGER PRIMARY KEY,
                    nama_pengguna TEXT NOT NULL,
                    nama_usaha TEXT NOT NULL,
                    batas_menipis INTEGER NOT NULL DEFAULT 5,
                    batas_aman INTEGER NOT NULL DEFAULT 10,
                    kategori_list TEXT NOT NULL,
                    satuan_list TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );
                """
            )
            migrate_from_json_if_empty(conn)
            conn.commit()
        finally:
            conn.close()


def ensure_db():
    if not os.path.exists(DB_PATH):
        init_db()


class InventarisHandler(BaseHTTPRequestHandler):
    def _parse_path(self):
        return urlparse(self.path).path.rstrip("/") or "/"

    def _kirim_json(self, status_code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _baca_body_json(self):
        panjang = int(self.headers.get("Content-Length", 0))
        if panjang == 0:
            return {}
        mentah = self.rfile.read(panjang).decode("utf-8")
        return json.loads(mentah)

    def _ambil_bearer_token(self):
        auth = self.headers.get("Authorization", "")
        if auth.lower().startswith("bearer "):
            return auth[7:].strip()
        return None

    def _authenticate(self, conn):
        token = self._ambil_bearer_token()
        if not token:
            return None, None

        payload = verify_signed_token(token)
        if not payload:
            return None, None

        username = str(payload["u"]).strip().lower()
        row = conn.execute(
            "SELECT * FROM users WHERE LOWER(username) = ?",
            (username,),
        ).fetchone()

        # Jika request mendarat di container serverless baru yang belum punya baris user baru tsb,
        # otomatis sinkronkan baris user + settings default dari payload token yang sudah terverifikasi HMAC.
        if not row:
            nama_lengkap = str(payload.get("n") or username).strip()
            nama_usaha = str(payload.get("e") or f"UMKM {nama_lengkap}").strip()
            now_iso = utc_now_iso()
            salt, placeholder_hash = make_password_hash(secrets.token_hex(24))
            with DB_LOCK:
                row = conn.execute(
                    "SELECT * FROM users WHERE LOWER(username) = ?",
                    (username,),
                ).fetchone()
                if not row:
                    cur = conn.execute(
                        """
                        INSERT INTO users (username, password_hash, password_salt, nama_lengkap, nama_usaha, created_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (username, placeholder_hash, salt, nama_lengkap, nama_usaha, now_iso),
                    )
                    user_id = cur.lastrowid
                    conn.execute(
                        """
                        INSERT INTO settings (user_id, nama_pengguna, nama_usaha, batas_menipis, batas_aman, kategori_list, satuan_list)
                        VALUES (?, ?, ?, 5, 10, ?, ?)
                        """,
                        (
                            user_id,
                            nama_lengkap,
                            nama_usaha,
                            json.dumps(DEFAULT_KATEGORI, ensure_ascii=False),
                            json.dumps(DEFAULT_SATUAN, ensure_ascii=False),
                        ),
                    )
                    conn.commit()
                    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()

        return token, row

    def _require_auth(self, conn):
        token, user_row = self._authenticate(conn)
        if not user_row:
            self._kirim_json(401, {"pesan": "Sesi tidak valid atau telah berakhir. Silakan login kembali."})
            return None, None
        return token, user_row

    def _ambil_id_dari_path(self, path):
        prefix = "/api/inventaris/"
        if not path.startswith(prefix):
            return None
        sisa = path[len(prefix):].strip("/")
        return int(sisa) if sisa.isdigit() else None

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_GET(self):
        ensure_db()
        path = self._parse_path()

        if path == "/api/health":
            self._kirim_json(200, {
                "status": "ok",
                "service": "GudangKu API (Vercel Serverless)",
                "demoEnabled": ENABLE_DEMO_MODE,
                "timestamp": utc_now_iso(),
            })
            return

        conn = get_db()
        try:
            if path == "/api/accounts":
                if not ENABLE_DEMO_MODE:
                    self._kirim_json(200, {"demoEnabled": False, "accounts": []})
                    return
                placeholders = ",".join("?" for _ in DEMO_USERNAMES)
                rows = conn.execute(
                    f"SELECT * FROM users WHERE LOWER(username) IN ({placeholders}) ORDER BY id ASC",
                    tuple(DEMO_USERNAMES),
                ).fetchall()
                self._kirim_json(200, {
                    "demoEnabled": True,
                    "accounts": [user_to_public(conn, r) for r in rows],
                })
                return

            if path == "/api/me":
                _, user_row = self._require_auth(conn)
                if not user_row:
                    return
                self._kirim_json(200, {"akun": user_to_public(conn, user_row)})
                return

            if path == "/api/inventaris":
                _, user_row = self._require_auth(conn)
                if not user_row:
                    return
                rows = conn.execute(
                    "SELECT * FROM items WHERE user_id = ? ORDER BY id ASC",
                    (user_row["id"],),
                ).fetchall()
                self._kirim_json(200, [row_to_item(r) for r in rows])
                return

            if path == "/api/riwayat":
                _, user_row = self._require_auth(conn)
                if not user_row:
                    return
                rows = conn.execute(
                    "SELECT * FROM logs WHERE user_id = ? ORDER BY id DESC LIMIT 200",
                    (user_row["id"],),
                ).fetchall()
                self._kirim_json(200, [row_to_log(r) for r in rows])
                return

            if path == "/api/pengaturan":
                _, user_row = self._require_auth(conn)
                if not user_row:
                    return
                self._kirim_json(200, get_settings_for_user(conn, user_row))
                return

            self._kirim_json(404, {"pesan": "Endpoint tidak ditemukan"})
        finally:
            conn.close()

    def do_POST(self):
        ensure_db()
        path = self._parse_path()
        try:
            data = self._baca_body_json()
        except (ValueError, json.JSONDecodeError):
            self._kirim_json(400, {"pesan": "Body JSON tidak valid."})
            return

        with DB_LOCK:
            conn = get_db()
            try:
                if path == "/api/login":
                    username = str(data.get("username", "")).strip().lower()
                    is_demo = bool(data.get("demo", False))
                    password = str(data.get("password", ""))

                    if is_demo and not ENABLE_DEMO_MODE:
                        self._kirim_json(403, {
                            "pesan": "Mode demo dinonaktifkan oleh server (ENABLE_DEMO_MODE=0)."
                        })
                        return

                    user_row = conn.execute(
                        "SELECT * FROM users WHERE LOWER(username) = ?",
                        (username,),
                    ).fetchone()

                    if not user_row:
                        self._kirim_json(401, {"pesan": "Username atau password salah."})
                        return

                    if is_demo:
                        if username not in DEMO_USERNAMES:
                            self._kirim_json(403, {"pesan": "Akun ini tidak mendukung login demo."})
                            return
                    else:
                        if not verify_password(password, user_row["password_salt"], user_row["password_hash"]):
                            self._kirim_json(401, {"pesan": "Username atau password salah."})
                            return

                    token, expires_at = create_session(conn, user_row["id"])
                    conn.commit()
                    self._kirim_json(200, {
                        "pesan": "Login berhasil",
                        "token": token,
                        "expiresAt": expires_at,
                        "akun": user_to_public(conn, user_row),
                    })
                    return

                if path == "/api/register":
                    username = str(data.get("username", "")).strip().lower()
                    password = str(data.get("password", ""))
                    nama_lengkap = str(data.get("namaLengkap", "")).strip()
                    nama_usaha = str(data.get("namaUsaha", "")).strip() or f"UMKM {nama_lengkap}"

                    if not USERNAME_RE.match(username):
                        self._kirim_json(400, {
                            "pesan": "Username harus 3–32 karakter (huruf, angka, _ atau -)."
                        })
                        return
                    if len(password) < 6:
                        self._kirim_json(400, {"pesan": "Password minimal 6 karakter."})
                        return
                    if not nama_lengkap:
                        self._kirim_json(400, {"pesan": "Nama lengkap wajib diisi."})
                        return

                    existing = conn.execute(
                        "SELECT id FROM users WHERE LOWER(username) = ?",
                        (username,),
                    ).fetchone()
                    if existing:
                        self._kirim_json(409, {"pesan": f'Username "{username}" sudah digunakan.'})
                        return

                    salt, pw_hash = make_password_hash(password)
                    now_iso = utc_now_iso()
                    cur = conn.execute(
                        """
                        INSERT INTO users (username, password_hash, password_salt, nama_lengkap, nama_usaha, created_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (username, pw_hash, salt, nama_lengkap, nama_usaha, now_iso),
                    )
                    user_id = cur.lastrowid

                    conn.execute(
                        """
                        INSERT INTO settings (user_id, nama_pengguna, nama_usaha, batas_menipis, batas_aman, kategori_list, satuan_list)
                        VALUES (?, ?, ?, 5, 10, ?, ?)
                        """,
                        (
                            user_id,
                            nama_lengkap,
                            nama_usaha,
                            json.dumps(DEFAULT_KATEGORI, ensure_ascii=False),
                            json.dumps(DEFAULT_SATUAN, ensure_ascii=False),
                        ),
                    )

                    token, expires_at = create_session(conn, user_id)
                    user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
                    conn.commit()
                    self._kirim_json(201, {
                        "pesan": "Akun berhasil dibuat",
                        "token": token,
                        "expiresAt": expires_at,
                        "akun": user_to_public(conn, user_row),
                    })
                    return

                if path == "/api/logout":
                    token, _ = self._require_auth(conn)
                    if not token:
                        return
                    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                    conn.commit()
                    self._kirim_json(200, {"pesan": "Logout berhasil"})
                    return

                if path == "/api/inventaris":
                    _, user_row = self._require_auth(conn)
                    if not user_row:
                        return

                    nama = str(data.get("nama", "")).strip()
                    kategori = str(data.get("kategori", "Bahan Baku")).strip() or "Bahan Baku"
                    satuan = str(data.get("satuan", "Pcs")).strip() or "Pcs"
                    try:
                        stok = max(0, int(data.get("stok", 0)))
                        harga = max(0, int(data.get("harga", 0)))
                    except (ValueError, TypeError):
                        self._kirim_json(400, {"pesan": "Stok dan harga harus berupa angka."})
                        return
                    expired_date = str(data.get("expiredDate", "")).strip()
                    supplier = str(data.get("supplier", "")).strip()
                    prioritas = 1 if data.get("prioritas") else 0

                    if not nama:
                        self._kirim_json(400, {"pesan": "Nama barang wajib diisi."})
                        return

                    dup = conn.execute(
                        """
                        SELECT * FROM items
                        WHERE user_id = ? AND LOWER(TRIM(nama)) = LOWER(?) AND LOWER(TRIM(satuan)) = LOWER(?)
                        """,
                        (user_row["id"], nama, satuan),
                    ).fetchone()

                    if dup:
                        stok_sebelum = dup["stok"]
                        stok_baru = stok_sebelum + stok
                        harga_baru = harga if harga > 0 else dup["harga"]
                        exp_baru = expired_date if expired_date else dup["expired_date"]
                        sup_baru = supplier if supplier else dup["supplier"]
                        prio_baru = 1 if (dup["prioritas"] or prioritas) else 0
                        conn.execute(
                            """
                            UPDATE items
                            SET stok = ?, harga = ?, expired_date = ?, supplier = ?, prioritas = ?
                            WHERE id = ? AND user_id = ?
                            """,
                            (stok_baru, harga_baru, exp_baru, sup_baru, prio_baru, dup["id"], user_row["id"]),
                        )
                        updated = conn.execute(
                            "SELECT * FROM items WHERE id = ? AND user_id = ?",
                            (dup["id"], user_row["id"]),
                        ).fetchone()
                        conn.commit()
                        self._kirim_json(200, {
                            **row_to_item(updated),
                            "_merged": True,
                            "_stokSebelum": stok_sebelum,
                        })
                        return

                    cur = conn.execute(
                        """
                        INSERT INTO items (user_id, nama, kategori, satuan, stok, harga, expired_date, supplier, prioritas)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (user_row["id"], nama, kategori, satuan, stok, harga, expired_date, supplier, prioritas),
                    )
                    created = conn.execute(
                        "SELECT * FROM items WHERE id = ? AND user_id = ?",
                        (cur.lastrowid, user_row["id"]),
                    ).fetchone()
                    conn.commit()
                    self._kirim_json(201, {**row_to_item(created), "_merged": False})
                    return

                if path == "/api/inventaris/import":
                    _, user_row = self._require_auth(conn)
                    if not user_row:
                        return

                    items = data.get("items", [])
                    if not isinstance(items, list) or len(items) == 0:
                        self._kirim_json(400, {"pesan": "Tidak ada data barang untuk diimpor."})
                        return

                    added = 0
                    merged = 0
                    skipped = 0

                    for raw in items:
                        if not isinstance(raw, dict):
                            skipped += 1
                            continue
                        nama = str(raw.get("nama", "")).strip()
                        satuan = str(raw.get("satuan", "Pcs")).strip() or "Pcs"
                        kategori = str(raw.get("kategori", "Bahan Baku")).strip() or "Bahan Baku"
                        try:
                            stok = max(0, int(raw.get("stok", 0)))
                            harga = max(0, int(raw.get("harga", 0)))
                        except (ValueError, TypeError):
                            skipped += 1
                            continue

                        if not nama:
                            skipped += 1
                            continue

                        expired_date = str(raw.get("expiredDate", "")).strip()
                        supplier = str(raw.get("supplier", "")).strip()
                        prioritas = 1 if raw.get("prioritas") else 0

                        dup = conn.execute(
                            """
                            SELECT * FROM items
                            WHERE user_id = ? AND LOWER(TRIM(nama)) = LOWER(?) AND LOWER(TRIM(satuan)) = LOWER(?)
                            """,
                            (user_row["id"], nama, satuan),
                        ).fetchone()

                        if dup:
                            conn.execute(
                                """
                                UPDATE items
                                SET stok = ?, harga = ?, expired_date = ?, supplier = ?, prioritas = ?
                                WHERE id = ? AND user_id = ?
                                """,
                                (
                                    dup["stok"] + stok,
                                    harga if harga > 0 else dup["harga"],
                                    expired_date if expired_date else dup["expired_date"],
                                    supplier if supplier else dup["supplier"],
                                    1 if (dup["prioritas"] or prioritas) else 0,
                                    dup["id"],
                                    user_row["id"],
                                ),
                            )
                            merged += 1
                        else:
                            conn.execute(
                                """
                                INSERT INTO items (user_id, nama, kategori, satuan, stok, harga, expired_date, supplier, prioritas)
                                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                                """,
                                (user_row["id"], nama, kategori, satuan, stok, harga, expired_date, supplier, prioritas),
                            )
                            added += 1

                    conn.commit()
                    self._kirim_json(200, {
                        "pesan": "Impor CSV selesai",
                        "added": added,
                        "merged": merged,
                        "skipped": skipped,
                        "total": added + merged,
                    })
                    return

                if path == "/api/riwayat":
                    _, user_row = self._require_auth(conn)
                    if not user_row:
                        return

                    try:
                        harga_snap = max(0, int(data.get("hargaSaatTransaksi", 0)))
                    except (ValueError, TypeError):
                        harga_snap = 0

                    waktu = str(data.get("waktu") or datetime.now().strftime("%d %b %Y, %H:%M:%S"))
                    cur = conn.execute(
                        """
                        INSERT INTO logs (user_id, waktu, jenis, nama, perubahan, stok_akhir, harga_saat_transaksi, operator, keterangan)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            user_row["id"],
                            waktu,
                            str(data.get("jenis", "Masuk")),
                            str(data.get("nama", "")),
                            str(data.get("perubahan", "")),
                            str(data.get("stokAkhir", "")),
                            harga_snap,
                            str(data.get("operator") or user_row["nama_lengkap"]),
                            str(data.get("keterangan", "")),
                        ),
                    )
                    conn.execute(
                        """
                        DELETE FROM logs
                        WHERE user_id = ? AND id NOT IN (
                            SELECT id FROM logs WHERE user_id = ? ORDER BY id DESC LIMIT 200
                        )
                        """,
                        (user_row["id"], user_row["id"]),
                    )
                    created = conn.execute("SELECT * FROM logs WHERE id = ?", (cur.lastrowid,)).fetchone()
                    conn.commit()
                    self._kirim_json(201, row_to_log(created))
                    return

                self._kirim_json(404, {"pesan": "Endpoint tidak ditemukan"})
            finally:
                conn.close()

    def do_PUT(self):
        ensure_db()
        path = self._parse_path()
        try:
            data = self._baca_body_json()
        except (ValueError, json.JSONDecodeError):
            self._kirim_json(400, {"pesan": "Body JSON tidak valid."})
            return

        with DB_LOCK:
            conn = get_db()
            try:
                _, user_row = self._require_auth(conn)
                if not user_row:
                    return

                if path == "/api/password":
                    current_password = str(data.get("currentPassword", ""))
                    new_password = str(data.get("newPassword", ""))

                    if not verify_password(current_password, user_row["password_salt"], user_row["password_hash"]):
                        self._kirim_json(401, {"pesan": "Password saat ini salah."})
                        return
                    if len(new_password) < 6:
                        self._kirim_json(400, {"pesan": "Password baru minimal 6 karakter."})
                        return

                    new_salt, new_hash = make_password_hash(new_password)
                    conn.execute(
                        "UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?",
                        (new_salt, new_hash, user_row["id"]),
                    )
                    conn.commit()
                    self._kirim_json(200, {"pesan": "Password berhasil diperbarui."})
                    return

                if path == "/api/pengaturan":
                    saat_ini = get_settings_for_user(conn, user_row)
                    nama_pengguna = str(data.get("namaPengguna", saat_ini["namaPengguna"])).strip() or saat_ini["namaPengguna"]
                    nama_usaha = str(data.get("namaUsaha", saat_ini["namaUsaha"])).strip() or saat_ini["namaUsaha"]
                    try:
                        batas_menipis = int(data.get("batasMenipis", saat_ini["batasMenipis"]))
                        batas_aman = int(data.get("batasAman", saat_ini["batasAman"]))
                    except (ValueError, TypeError):
                        self._kirim_json(400, {"pesan": "Ambang batas harus berupa angka."})
                        return

                    if batas_menipis < 1 or batas_aman <= batas_menipis:
                        self._kirim_json(400, {
                            "pesan": "Batas Stok Aman harus lebih besar dari Batas Stok Menipis (minimal 1)."
                        })
                        return

                    kat_list = bersihkan_daftar(data.get("kategoriList", saat_ini["kategoriList"]), saat_ini["kategoriList"])
                    sat_list = bersihkan_daftar(data.get("satuanList", saat_ini["satuanList"]), saat_ini["satuanList"])

                    conn.execute(
                        """
                        INSERT INTO settings (user_id, nama_pengguna, nama_usaha, batas_menipis, batas_aman, kategori_list, satuan_list)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(user_id) DO UPDATE SET
                            nama_pengguna = excluded.nama_pengguna,
                            nama_usaha = excluded.nama_usaha,
                            batas_menipis = excluded.batas_menipis,
                            batas_aman = excluded.batas_aman,
                            kategori_list = excluded.kategori_list,
                            satuan_list = excluded.satuan_list
                        """,
                        (
                            user_row["id"],
                            nama_pengguna,
                            nama_usaha,
                            batas_menipis,
                            batas_aman,
                            json.dumps(kat_list, ensure_ascii=False),
                            json.dumps(sat_list, ensure_ascii=False),
                        ),
                    )
                    conn.execute(
                        "UPDATE users SET nama_lengkap = ?, nama_usaha = ? WHERE id = ?",
                        (nama_pengguna, nama_usaha, user_row["id"]),
                    )
                    conn.commit()
                    self._kirim_json(200, {
                        "namaPengguna": nama_pengguna,
                        "namaUsaha": nama_usaha,
                        "batasMenipis": batas_menipis,
                        "batasAman": batas_aman,
                        "kategoriList": kat_list,
                        "satuanList": sat_list,
                    })
                    return

                item_id = self._ambil_id_dari_path(path)
                if item_id is None:
                    self._kirim_json(400, {"pesan": "ID barang tidak valid"})
                    return

                target = conn.execute(
                    "SELECT * FROM items WHERE id = ? AND user_id = ?",
                    (item_id, user_row["id"]),
                ).fetchone()
                if not target:
                    self._kirim_json(404, {"pesan": "Barang tidak ditemukan"})
                    return

                nama_baru = str(data.get("nama", target["nama"])).strip() or target["nama"]
                satuan_baru = str(data.get("satuan", target["satuan"])).strip() or target["satuan"]

                dup = conn.execute(
                    """
                    SELECT id FROM items
                    WHERE user_id = ? AND id != ?
                      AND LOWER(TRIM(nama)) = LOWER(?)
                      AND LOWER(TRIM(satuan)) = LOWER(?)
                    """,
                    (user_row["id"], item_id, nama_baru, satuan_baru),
                ).fetchone()
                if dup:
                    self._kirim_json(409, {
                        "pesan": f'Barang "{nama_baru}" dengan satuan {satuan_baru} sudah ada di inventaris.'
                    })
                    return

                try:
                    stok_baru = max(0, int(data.get("stok", target["stok"])))
                    harga_baru = max(0, int(data.get("harga", target["harga"])))
                except (ValueError, TypeError):
                    self._kirim_json(400, {"pesan": "Stok dan harga harus berupa angka."})
                    return

                kategori_baru = str(data.get("kategori", target["kategori"])).strip() or target["kategori"]
                expired_baru = str(data.get("expiredDate", target["expired_date"])).strip()
                supplier_baru = str(data.get("supplier", target["supplier"])).strip()
                prio_baru = 1 if data.get("prioritas", target["prioritas"]) else 0

                conn.execute(
                    """
                    UPDATE items
                    SET nama = ?, kategori = ?, satuan = ?, stok = ?, harga = ?, expired_date = ?, supplier = ?, prioritas = ?
                    WHERE id = ? AND user_id = ?
                    """,
                    (
                        nama_baru,
                        kategori_baru,
                        satuan_baru,
                        stok_baru,
                        harga_baru,
                        expired_baru,
                        supplier_baru,
                        prio_baru,
                        item_id,
                        user_row["id"],
                    ),
                )
                updated = conn.execute(
                    "SELECT * FROM items WHERE id = ? AND user_id = ?",
                    (item_id, user_row["id"]),
                ).fetchone()
                conn.commit()
                self._kirim_json(200, row_to_item(updated))
            finally:
                conn.close()

    def do_DELETE(self):
        ensure_db()
        path = self._parse_path()
        with DB_LOCK:
            conn = get_db()
            try:
                _, user_row = self._require_auth(conn)
                if not user_row:
                    return

                if path == "/api/riwayat":
                    conn.execute("DELETE FROM logs WHERE user_id = ?", (user_row["id"],))
                    conn.commit()
                    self._kirim_json(200, {"pesan": "Riwayat berhasil dibersihkan"})
                    return

                item_id = self._ambil_id_dari_path(path)
                if item_id is None:
                    self._kirim_json(400, {"pesan": "ID barang tidak valid"})
                    return

                cur = conn.execute(
                    "DELETE FROM items WHERE id = ? AND user_id = ?",
                    (item_id, user_row["id"]),
                )
                if cur.rowcount == 0:
                    self._kirim_json(404, {"pesan": "Barang tidak ditemukan"})
                    return

                conn.commit()
                self._kirim_json(200, {"pesan": "Barang berhasil dihapus"})
            finally:
                conn.close()


# Inisialisasi otomatis saat cold start Vercel Serverless
init_db()


class handler(InventarisHandler):
    pass
