# GudangKu — Manajemen Stok UMKM

Aplikasi web manajemen inventaris UMKM berbasis **HTML5, External CSS, Vanilla JavaScript (ES Modules)**, dan **Python Serverless API (SQLite)**.

## Fitur Utama
- Login & Registrasi akun/perusahaan baru (autentikasi `PBKDF2-HMAC-SHA256` + `Bearer Token`).
- Dashboard KPI interaktif dengan *Dynamic Arc Gauge* SVG.
- Manajemen Inventaris lengkap: pencarian, filter multi-kriteria, sorting FEFO (*First Expired, First Out*), anti-duplikat Nama + Satuan (`409 Conflict`), penyesuaian stok massal, tombol *Undo* 4 detik, dan *Per-Item Queue*.
- Impor & Ekspor CSV (terfilter & laporan lengkap) serta Cetak/Export PDF (`@media print`).
- Laporan analisis stok, Total Nilai Aset Gudang, dan Estimasi Biaya Restock.
- Riwayat aktivitas stok (*timeline*) dengan snapshot `hargaSaatTransaksi`.
- Kategori & satuan kustom per akun + Ubah Password.
- PWA ringan dengan mode *Offline Read-Only*.

## Struktur Folder
- `public/` — Frontend statis (`index.html`, `style.css`, `manifest.json`, `icon.svg`, `sw.js`, `js/*.js`).
- `api/` — Backend Python serverless (`index.py`, `data_nadia.json`).
- `vercel.json` — Konfigurasi routing static + serverless `/api/*`.

## Akun Demo
- **Username:** `nadia`
- **Password:** `nadia123`
- *(Atau klik tombol **Daftar Akun** untuk membuat akun dan nama usaha baru sendiri.)*

> **Catatan Production:** Login demo cepat dapat dimatikan dengan menambahkan Environment Variable `ENABLE_DEMO_MODE=0` di Vercel. Karena SQLite disimpan di `/tmp/gudangku.db` pada serverless function, data perubahan bersifat sementara (cocok untuk demo online).

## Deploy ke Vercel
1. Push repository ini ke GitHub.
2. Buka https://vercel.com/new dan import repository.
3. Klik **Deploy** (pengaturan build sudah dikonfigurasi di `vercel.json`).
