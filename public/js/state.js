// Modul State Terpusat & Helper Data
export const SESSION_KEY = "gudangku_session_user";
export const TOKEN_KEY = "gudangku_auth_token";
export const OFFLINE_SNAPSHOT_KEY = "gudangku_offline_snapshot";
export const ITEMS_PER_PAGE = 10;

export const state = {
  akunAktif: null,
  menuAktif: "dashboard",
  isOffline: false,
  offlineSavedAt: null,
  semuaBarang: [],
  daftarRiwayat: [],
  pengaturan: {
    namaPengguna: "",
    namaUsaha: "",
    batasMenipis: 5,
    batasAman: 10,
    kategoriList: ["Bahan Baku", "Produk Jadi", "Kemasan"],
    satuanList: ["Pcs", "Kg", "Dus"],
  },
  filter: {
    cari: "",
    kategori: "",
    satuan: "",
    status: "",
    sort: "stok-asc",
  },
  pageInventaris: 1,
  pageRiwayat: 1,
  filterRiwayat: "",
};

// Menghasilkan 2 huruf inisial dari nama lengkap (contoh: Nadia Kusuma -> NK)
export function getInisial(nama) {
  const kata = String(nama || "GK")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (kata.length === 0) return "GK";
  if (kata.length === 1) return kata[0].slice(0, 2).toUpperCase();
  return (kata[0][0] + kata[1][0]).toUpperCase();
}

export function getAvatarClass(username) {
  return username === "nadia" ? "avatar-emerald" : "avatar-indigo";
}

// Menentukan status stok berdasarkan ambang batas pengaturan
export function getStatusStok(stok) {
  const { batasMenipis, batasAman } = state.pengaturan;
  if (stok >= batasAman) {
    return { key: "aman", label: "Stok Aman", className: "status-aman", isMenipis: false };
  }
  if (stok >= batasMenipis) {
    return { key: "sedang", label: "Stok Sedang", className: "status-sedang", isMenipis: false };
  }
  return { key: "menipis", label: "Stok Menipis", className: "status-menipis", isMenipis: true };
}

export function getClassKategori(kategori) {
  if (kategori === "Produk Jadi") return "badge-kategori kat-produk-jadi";
  if (kategori === "Kemasan") return "badge-kategori kat-kemasan";
  return "badge-kategori kat-bahan-baku";
}

export function formatWaktuSekarang() {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date());
}

export function formatTanggalHariIni() {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date());
}

export function formatRupiah(angka) {
  const nilai = Math.max(0, Number(angka) || 0);
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(nilai);
}

// Menghitung informasi tanggal kedaluwarsa & peringatan FEFO (H-7 / Kadaluarsa)
export function getExpiredInfo(expiredDate) {
  const teks = String(expiredDate || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(teks)) return null;

  const [y, m, d] = teks.split("-").map(Number);
  const expDate = new Date(y, m - 1, d);
  if (
    expDate.getFullYear() !== y ||
    expDate.getMonth() !== m - 1 ||
    expDate.getDate() !== d
  ) {
    return null;
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((expDate.getTime() - today.getTime()) / 86400000);

  const formatted = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(expDate);

  if (diffDays < 0) {
    return {
      status: "expired",
      diffDays,
      label: "Kadaluarsa",
      formatted,
      badgeClass: "badge-expired",
    };
  }
  if (diffDays === 0) {
    return {
      status: "soon",
      diffDays,
      label: "Exp Hari Ini",
      formatted,
      badgeClass: "badge-exp-soon",
    };
  }
  if (diffDays <= 7) {
    return {
      status: "soon",
      diffDays,
      label: `Exp H-${diffDays}`,
      formatted,
      badgeClass: "badge-exp-soon",
    };
  }
  return {
    status: "ok",
    diffDays,
    label: formatted,
    formatted,
    badgeClass: "badge-exp-ok",
  };
}

// Mengambil daftar barang yang sudah disaring dan diurutkan
export function getFilteredSortedBarang() {
  const { cari, kategori, satuan, status, sort } = state.filter;
  const keyword = cari.trim().toLowerCase();

  const tersaring = state.semuaBarang.filter((barang) => {
    const cocokCari =
      !keyword ||
      barang.nama.toLowerCase().includes(keyword) ||
      barang.kategori.toLowerCase().includes(keyword) ||
      String(barang.supplier || "").toLowerCase().includes(keyword);
    const cocokKat = !kategori || barang.kategori === kategori;
    const cocokSat = !satuan || barang.satuan === satuan;
    const cocokStat = !status || getStatusStok(barang.stok).key === status;
    return cocokCari && cocokKat && cocokSat && cocokStat;
  });

  return [...tersaring].sort((a, b) => {
    if (sort === "stok-asc") return a.stok - b.stok || a.nama.localeCompare(b.nama);
    if (sort === "stok-desc") return b.stok - a.stok || a.nama.localeCompare(b.nama);
    if (sort === "nama-asc") return a.nama.localeCompare(b.nama);
    if (sort === "fefo-asc") {
      const aExp = String(a.expiredDate || "").trim();
      const bExp = String(b.expiredDate || "").trim();
      if (aExp && !bExp) return -1;
      if (!aExp && bExp) return 1;
      if (aExp && bExp) return aExp.localeCompare(bExp) || a.nama.localeCompare(b.nama);
      return a.nama.localeCompare(b.nama);
    }
    return b.id - a.id; // terbaru
  });
}

// Parser CSV ringan murni JS (mendukung tanda kutip ganda, koma di dalam kutip, CRLF/LF)
export function parseCsvText(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const src = String(text || "").replace(/^\uFEFF/, "");

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    const next = src[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);
  return rows;
}

// Helper unduh file CSV
export function downloadCSV(filename, rows) {
  const csvContent = rows.join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function escapeCsv(val) {
  return `"${String(val ?? "").replace(/"/g, '""')}"`;
}

// Menyimpan snapshot data terakhir untuk mode offline baca-saja (PWA)
export function saveOfflineSnapshot() {
  if (!state.akunAktif) return;
  try {
    const payload = {
      savedAt: formatWaktuSekarang(),
      akunAktif: state.akunAktif,
      semuaBarang: state.semuaBarang,
      daftarRiwayat: state.daftarRiwayat,
      pengaturan: state.pengaturan,
    };
    localStorage.setItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(payload));
    state.offlineSavedAt = payload.savedAt;
  } catch {
    // Abaikan jika quota localStorage penuh
  }
}

export function loadOfflineSnapshot() {
  try {
    const raw = localStorage.getItem(OFFLINE_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.akunAktif) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearOfflineSnapshot() {
  localStorage.removeItem(OFFLINE_SNAPSHOT_KEY);
  state.offlineSavedAt = null;
}
