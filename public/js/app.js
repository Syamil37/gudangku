// Entry Point Utama GudangKu v3.3 (SQLite, Token Auth, PWA Offline Read-Only)
import * as api from "./api.js";
import {
  state,
  SESSION_KEY,
  TOKEN_KEY,
  getInisial,
  getAvatarClass,
  getStatusStok,
  formatWaktuSekarang,
  formatTanggalHariIni,
  getFilteredSortedBarang,
  downloadCSV,
  escapeCsv,
  parseCsvText,
  saveOfflineSnapshot,
  loadOfflineSnapshot,
  clearOfflineSnapshot,
} from "./state.js";
import {
  showToast,
  showConfirmModal,
  openEditModal,
  openImportModal,
  renderImportPreview,
  openMobileDrawer,
  closeMobileDrawer,
  updateConnectionUI,
  setOfflineModeUI,
} from "./ui.js";
import {
  renderProfilDanLegenda,
  renderPengaturanPreview,
  renderDashboard,
  renderInventaris,
  renderLaporan,
  renderRiwayat,
} from "./pages.js";

const loginScreen = document.getElementById("login-screen");
const appLayout = document.getElementById("app-layout");
const tabLogin = document.getElementById("tab-login");
const tabRegister = document.getElementById("tab-register");
const formLogin = document.getElementById("form-login");
const formRegister = document.getElementById("form-register");
const inputLoginUser = document.getElementById("login-username");
const inputLoginPass = document.getElementById("login-password");
const pesanLogin = document.getElementById("pesan-login");
const pesanRegister = document.getElementById("pesan-register");
const demoSection = document.getElementById("demo-accounts-section");
const demoAccountsList = document.getElementById("demo-accounts-list");

const navLinks = document.querySelectorAll(".nav-link");
const pageMap = {
  dashboard: document.getElementById("page-dashboard"),
  inventaris: document.getElementById("page-inventaris"),
  laporan: document.getElementById("page-laporan"),
  riwayat: document.getElementById("page-riwayat"),
  pengaturan: document.getElementById("page-pengaturan"),
};
const titleMap = {
  dashboard: "Dashboard",
  inventaris: "Inventaris",
  laporan: "Laporan",
  riwayat: "Riwayat",
  pengaturan: "Pengaturan",
};

function requireOnlineForMutation() {
  if (state.isOffline) {
    showToast(
      "Mode offline (baca-saja). Hubungkan kembali ke server untuk mengubah data.",
      "warning"
    );
    return false;
  }
  return true;
}

function setOfflineState(isOffline, savedAt = null) {
  state.isOffline = Boolean(isOffline);
  if (savedAt) state.offlineSavedAt = savedAt;
  setOfflineModeUI(state.isOffline, state.offlineSavedAt);
  updateConnectionUI(!state.isOffline);
}

// Merender ulang seluruh halaman dari state terbaru
function renderAll() {
  renderProfilDanLegenda({
    onRemoveKategori: handleRemoveKategori,
    onRemoveSatuan: handleRemoveSatuan,
  });
  renderDashboard({ onQuickRestock: handleQuickRestock });
  renderInventaris({
    onStepStok: handleStepStok,
    onEdit: (barang) => {
      if (!requireOnlineForMutation()) return;
      openEditModal(barang, "tetap", handleEditSubmit);
    },
    onDelete: handleDeleteBarang,
  });
  renderLaporan({ onQuickRestock: handleQuickRestock });
  renderRiwayat();
  setOfflineModeUI(state.isOffline, state.offlineSavedAt);
}

// Berpindah halaman (dengan opsi mengaktifkan filter status otomatis)
function navigateTo(menu, presetStatus = null) {
  state.menuAktif = menu;
  document.getElementById("topbar-title").textContent = titleMap[menu] || "Dashboard";

  navLinks.forEach((link) => {
    link.classList.toggle("active", link.dataset.menu === menu);
  });

  Object.entries(pageMap).forEach(([key, section]) => {
    section.classList.toggle("hidden", key !== menu);
  });

  if (menu === "inventaris" && presetStatus !== null) {
    state.filter.status = presetStatus;
    state.pageInventaris = 1;
    document.getElementById("filter-status").value = presetStatus;
    renderInventaris({
      onStepStok: handleStepStok,
      onEdit: (barang) => {
        if (!requireOnlineForMutation()) return;
        openEditModal(barang, "tetap", handleEditSubmit);
      },
      onDelete: handleDeleteBarang,
    });
  }

  closeMobileDrawer();
}

// Switch tab Masuk / Daftar Akun
function setAuthTab(mode) {
  const isRegister = mode === "register";
  tabLogin.classList.toggle("active", !isRegister);
  tabLogin.setAttribute("aria-selected", String(!isRegister));
  tabRegister.classList.toggle("active", isRegister);
  tabRegister.setAttribute("aria-selected", String(isRegister));

  formLogin.classList.toggle("hidden", isRegister);
  formRegister.classList.toggle("hidden", !isRegister);
  pesanLogin.textContent = "";
  pesanRegister.textContent = "";
}

// Memeriksa koneksi Backend API (Online/Offline + Latency)
async function cekKoneksiApi(tampilkanToast = false) {
  try {
    const res = await api.pingHealth();
    updateConnectionUI(true, res.latencyMs);
    if (tampilkanToast) {
      showToast(`Backend Online (Ping ${res.latencyMs} ms)`, "success");
    }
    return true;
  } catch {
    updateConnectionUI(false);
    if (tampilkanToast) {
      showToast("Gagal terhubung ke Backend API di localhost:8080.", "error");
    }
    return false;
  }
}

// Memuat daftar akun demo publik (disembunyikan otomatis bila ENABLE_DEMO_MODE=0)
async function muatDaftarAkunDemo() {
  try {
    const res = await api.fetchAccounts();
    const demoEnabled = Boolean(res?.demoEnabled);
    const accounts = Array.isArray(res?.accounts) ? res.accounts : [];

    demoSection.classList.toggle("hidden", !demoEnabled || accounts.length === 0);
    if (!demoEnabled || accounts.length === 0) return;

    demoAccountsList.innerHTML = "";
    accounts.forEach((akun) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "demo-chip";
      btn.dataset.demoUser = akun.username;

      const av = document.createElement("span");
      av.className = `avatar-initials ${getAvatarClass(akun.username)}`;
      av.textContent = getInisial(akun.namaLengkap);

      const info = document.createElement("span");
      info.className = "demo-info";
      const strong = document.createElement("strong");
      strong.textContent = akun.namaLengkap;
      const span = document.createElement("span");
      span.textContent = `@${akun.username} · ${akun.namaUsaha}`;
      info.append(strong, span);

      const badge = document.createElement("span");
      badge.className = "demo-badge";
      badge.textContent = "Masuk →";

      btn.append(av, info, badge);
      btn.addEventListener("click", () => handleDemoLogin(akun.username));
      demoAccountsList.appendChild(btn);
    });
  } catch {
    // Jika backend offline di halaman login, tetap biarkan tombol demo terhubung untuk retry
    demoAccountsList.querySelectorAll("[data-demo-user]").forEach((btn) => {
      btn.onclick = () => handleDemoLogin(btn.dataset.demoUser);
    });
  }
}

// Memaksa kembali ke halaman login saat token tidak valid / kedaluwarsa (401)
function resetToLogin(message = "") {
  api.clearAuthToken();
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(SESSION_KEY);
  state.akunAktif = null;
  state.semuaBarang = [];
  state.daftarRiwayat = [];
  setOfflineState(false);

  appLayout.classList.add("hidden");
  loginScreen.classList.remove("hidden");
  setAuthTab("login");
  if (message) pesanLogin.textContent = message;
  muatDaftarAkunDemo();
}

// Memuat seluruh data milik akun aktif dari backend (autentikasi via Bearer Token)
async function muatSemuaDataAkun({ fallbackToSnapshot = false } = {}) {
  document.getElementById("set-api-url").value = `${api.API_BASE}/inventaris`;

  try {
    const [inventaris, riwayat, pengaturan] = await Promise.all([
      api.getInventaris(),
      api.getRiwayat(),
      api.getPengaturan(),
    ]);

    state.semuaBarang = Array.isArray(inventaris) ? inventaris : [];
    state.daftarRiwayat = Array.isArray(riwayat) ? riwayat : [];
    state.pengaturan = {
      ...pengaturan,
      kategoriList:
        Array.isArray(pengaturan?.kategoriList) && pengaturan.kategoriList.length > 0
          ? pengaturan.kategoriList
          : ["Bahan Baku", "Produk Jadi", "Kemasan"],
      satuanList:
        Array.isArray(pengaturan?.satuanList) && pengaturan.satuanList.length > 0
          ? pengaturan.satuanList
          : ["Pcs", "Kg", "Dus"],
    };

    setOfflineState(false);
    saveOfflineSnapshot();
    renderAll();
    return true;
  } catch (error) {
    if (error.status === 401) {
      resetToLogin("Sesi Anda telah berakhir. Silakan login kembali.");
      return false;
    }

    console.error("Gagal memuat data akun:", error);
    if (fallbackToSnapshot) {
      const snap = loadOfflineSnapshot();
      if (snap) {
        state.akunAktif = snap.akunAktif;
        state.semuaBarang = Array.isArray(snap.semuaBarang) ? snap.semuaBarang : [];
        state.daftarRiwayat = Array.isArray(snap.daftarRiwayat) ? snap.daftarRiwayat : [];
        state.pengaturan = snap.pengaturan || state.pengaturan;
        setOfflineState(true, snap.savedAt);
        renderAll();
        showToast("Backend offline. Menampilkan snapshot terakhir (baca-saja).", "warning");
        return false;
      }
    }

    setOfflineState(true, state.offlineSavedAt);
    renderAll();
    showToast("Backend tidak terjangkau. Beralih ke mode offline baca-saja.", "warning");
    return false;
  }
}

// Antrean eksekusi per item (mencegah race condition saat klik cepat -1 / +1 atau Undo)
const itemActionQueues = new Map();

function enqueueItemAction(itemId, taskFn) {
  const prev = itemActionQueues.get(itemId) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(taskFn)
    .finally(() => {
      if (itemActionQueues.get(itemId) === next) {
        itemActionQueues.delete(itemId);
      }
    });
  itemActionQueues.set(itemId, next);
  return next;
}

// Mencatat riwayat ke backend (termasuk snapshot hargaSaatTransaksi)
async function catatRiwayatServer(
  jenis,
  nama,
  perubahan,
  stokAkhir,
  keterangan,
  hargaSaatTransaksi = 0
) {
  const entri = {
    waktu: formatWaktuSekarang(),
    jenis,
    nama,
    perubahan,
    stokAkhir,
    hargaSaatTransaksi: Math.max(0, Number(hargaSaatTransaksi) || 0),
    operator: state.pengaturan.namaPengguna || state.akunAktif.namaLengkap,
    keterangan,
  };

  try {
    const created = await api.addRiwayat(entri);
    state.daftarRiwayat.unshift(created || entri);
    state.daftarRiwayat = state.daftarRiwayat.slice(0, 200);
    saveOfflineSnapshot();
  } catch (error) {
    console.error("Gagal menyimpan riwayat:", error);
  }
}

// Masuk ke aplikasi setelah login/register berhasil
async function masukAplikasi(akun, token = null, { offlineSnapshot = null } = {}) {
  state.akunAktif = akun;
  if (token) {
    api.setAuthToken(token);
    localStorage.setItem(TOKEN_KEY, token);
  }
  localStorage.setItem(SESSION_KEY, akun.username);

  loginScreen.classList.add("hidden");
  appLayout.classList.remove("hidden");
  pesanLogin.textContent = "";
  pesanRegister.textContent = "";

  // Reset filter
  state.filter = { cari: "", kategori: "", satuan: "", status: "", sort: "stok-asc" };
  state.pageInventaris = 1;
  state.pageRiwayat = 1;
  state.filterRiwayat = "";
  document.getElementById("cari-barang").value = "";
  document.getElementById("filter-kategori").value = "";
  document.getElementById("filter-satuan").value = "";
  document.getElementById("filter-status").value = "";
  document.getElementById("sort-inventaris").value = "stok-asc";
  document.getElementById("filter-riwayat").value = "";

  navigateTo("dashboard");

  if (offlineSnapshot) {
    state.semuaBarang = Array.isArray(offlineSnapshot.semuaBarang) ? offlineSnapshot.semuaBarang : [];
    state.daftarRiwayat = Array.isArray(offlineSnapshot.daftarRiwayat) ? offlineSnapshot.daftarRiwayat : [];
    state.pengaturan = offlineSnapshot.pengaturan || state.pengaturan;
    setOfflineState(true, offlineSnapshot.savedAt);
    renderAll();
    return;
  }

  await cekKoneksiApi(false);
  await muatSemuaDataAkun({ fallbackToSnapshot: true });
}

// Handler Login Form (verifikasi PBKDF2 di backend POST /api/login)
async function handleLoginSubmit(event) {
  event.preventDefault();
  pesanLogin.textContent = "";

  try {
    const res = await api.loginApi({
      username: inputLoginUser.value.trim(),
      password: inputLoginPass.value,
    });
    formLogin.reset();
    showToast(`Selamat datang, ${res.akun.namaLengkap}!`, "success");
    await masukAplikasi(res.akun, res.token);
  } catch (error) {
    pesanLogin.textContent = error.message || "Gagal login. Pastikan backend aktif.";
  }
}

// Handler Register Form (POST /api/register)
async function handleRegisterSubmit(event) {
  event.preventDefault();
  pesanRegister.textContent = "";

  const namaLengkap = document.getElementById("reg-nama").value.trim();
  const namaUsaha = document.getElementById("reg-usaha").value.trim();
  const username = document.getElementById("reg-username").value.trim();
  const password = document.getElementById("reg-password").value;

  try {
    const res = await api.registerApi({
      namaLengkap,
      namaUsaha,
      username,
      password,
    });
    formRegister.reset();
    showToast(`Akun "${res.akun.username}" berhasil dibuat!`, "success");
    await masukAplikasi(res.akun, res.token);
  } catch (error) {
    pesanRegister.textContent = error.message || "Gagal mendaftar akun.";
  }
}

// Handler Akun Demo Cepat (aktif hanya saat ENABLE_DEMO_MODE=1 di server)
async function handleDemoLogin(username) {
  pesanLogin.textContent = "";
  try {
    const res = await api.loginApi({ username, demo: true });
    showToast(`Masuk sebagai ${res.akun.namaLengkap}`, "success");
    await masukAplikasi(res.akun, res.token);
  } catch (error) {
    pesanLogin.textContent =
      error.message || "Backend belum aktif. Jalankan 'python backend/server.py' terlebih dahulu.";
  }
}

// Handler Logout (hapus token sesi di server & snapshot lokal)
async function handleLogout() {
  const yakin = await showConfirmModal({
    title: "Keluar dari Akun",
    message: `Apakah Anda yakin ingin keluar dari akun ${state.pengaturan.namaPengguna}?`,
    confirmText: "Keluar",
    danger: true,
  });
  if (!yakin) return;

  try {
    if (!state.isOffline && api.getAuthToken()) {
      await api.logoutApi();
    }
  } catch {
    // Tetap logout lokal meski server offline
  }

  clearOfflineSnapshot();
  resetToLogin("");
  showToast("Anda berhasil keluar dari akun.", "success");
}

// Handler Coba Hubungkan Ulang dari Banner Offline
async function handleReconnect() {
  const online = await cekKoneksiApi(false);
  if (!online) {
    showToast("Backend masih belum terjangkau.", "warning");
    return;
  }

  try {
    const me = await api.getMe();
    state.akunAktif = me.akun;
    const loaded = await muatSemuaDataAkun({ fallbackToSnapshot: false });
    if (loaded) {
      showToast("Kembali online! Data disinkronkan dari server.", "success");
    }
  } catch (error) {
    if (error.status === 401) {
      resetToLogin("Sesi Anda telah berakhir. Silakan login kembali.");
    } else {
      showToast("Gagal menyinkronkan data dari server.", "error");
    }
  }
}

// Handler Tambah Barang (Cek duplikat Nama + Satuan vs Nama sama Beda Satuan)
async function handleTambahBarang(event) {
  event.preventDefault();
  if (!requireOnlineForMutation()) return;

  const nama = document.getElementById("nama-barang").value.trim();
  const stok = Number(document.getElementById("jumlah-stok").value);
  const harga = Math.max(0, Number(document.getElementById("harga-barang").value) || 0);
  const expiredDate = document.getElementById("expired-barang").value.trim();
  const supplier = document.getElementById("supplier-barang").value.trim();
  const kategori = document.getElementById("kategori").value;
  const satuan =
    document.querySelector('input[name="satuan"]:checked')?.value ||
    state.pengaturan.satuanList[0] ||
    "Pcs";
  const prioritas = document.getElementById("prioritas").checked;

  if (!nama || stok < 1) {
    showToast("Nama barang wajib diisi dan stok awal minimal 1.", "warning");
    return;
  }

  const bedaSatuan = state.semuaBarang.find(
    (item) =>
      item.nama.trim().toLowerCase() === nama.toLowerCase() &&
      item.satuan.trim().toLowerCase() !== satuan.toLowerCase()
  );

  if (bedaSatuan) {
    const lanjut = await showConfirmModal({
      title: "Nama Sama dengan Satuan Berbeda",
      message: `"${bedaSatuan.nama}" sudah tercatat dalam satuan ${bedaSatuan.satuan}. Karena Anda memilih satuan ${satuan}, barang ini akan disimpan sebagai item terpisah agar satuan tidak rancu. Lanjutkan?`,
      confirmText: "Simpan Terpisah",
      danger: false,
    });
    if (!lanjut) return;
  }

  try {
    const hasil = await api.createInventaris({
      nama,
      stok,
      harga,
      expiredDate,
      supplier,
      kategori,
      satuan,
      prioritas,
    });

    const hargaSnap = Number(hasil.harga) || harga;
    if (hasil._merged) {
      await catatRiwayatServer(
        "Masuk",
        hasil.nama,
        `+${stok} ${hasil.satuan}`,
        `${hasil.stok} ${hasil.satuan}`,
        "Gabung stok (nama & satuan sama)",
        hargaSnap
      );
      showToast(
        `"${hasil.nama}" digabungkan: ${hasil._stokSebelum} + ${stok} = ${hasil.stok} ${hasil.satuan}`,
        "success"
      );
    } else {
      await catatRiwayatServer(
        "Masuk",
        hasil.nama,
        `+${stok} ${hasil.satuan}`,
        `${hasil.stok} ${hasil.satuan}`,
        "Tambah barang baru",
        hargaSnap
      );
      showToast(`"${hasil.nama}" berhasil ditambahkan ke inventaris.`, "success");
    }

    document.getElementById("form-barang").reset();
    document.getElementById("jumlah-stok").value = "1";
    document.getElementById("harga-barang").value = "0";
    document.getElementById("expired-barang").value = "";
    document.getElementById("supplier-barang").value = "";
    await muatSemuaDataAkun();
  } catch (error) {
    if (error.status === 401) {
      resetToLogin("Sesi berakhir. Silakan login kembali.");
      return;
    }
    showToast(error.message || "Gagal menambahkan barang.", "error");
  }
}

// Helper Undo perubahan stok dalam antrean item yang sama
function handleUndoStok(itemId, deltaUndo, alasan) {
  if (!requireOnlineForMutation()) return Promise.resolve();
  return enqueueItemAction(itemId, async () => {
    const terkini = state.semuaBarang.find((b) => b.id === itemId);
    if (!terkini) return;

    const stokKembali = Math.max(0, terkini.stok + deltaUndo);
    const selisihNyata = stokKembali - terkini.stok;
    if (selisihNyata === 0) return;

    try {
      const updated = await api.updateInventaris(itemId, {
        ...terkini,
        stok: stokKembali,
      });

      const idx = state.semuaBarang.findIndex((b) => b.id === itemId);
      if (idx !== -1) state.semuaBarang[idx] = updated;

      const jenis = selisihNyata > 0 ? "Masuk" : "Keluar";
      const tanda = selisihNyata > 0 ? `+${selisihNyata}` : `${selisihNyata}`;
      await catatRiwayatServer(
        jenis,
        updated.nama,
        `${tanda} ${updated.satuan}`,
        `${stokKembali} ${updated.satuan}`,
        alasan || "Pembatalan aksi sebelumnya (Undo)",
        updated.harga || 0
      );

      saveOfflineSnapshot();
      renderAll();
      showToast(
        `Aksi dibatalkan. Stok "${updated.nama}" kembali ke ${stokKembali} ${updated.satuan}.`,
        "warning"
      );
    } catch (error) {
      if (error.status === 401) {
        resetToLogin("Sesi berakhir. Silakan login kembali.");
        return;
      }
      showToast(error.message || "Gagal membatalkan perubahan stok.", "error");
    }
  });
}

// Handler Step Stok (-1 / +1) dengan antrean per item & Toast Undo 4 detik
function handleStepStok(barang, delta) {
  if (!requireOnlineForMutation()) return Promise.resolve();
  return enqueueItemAction(barang.id, async () => {
    const terkini = state.semuaBarang.find((b) => b.id === barang.id) || barang;
    const stokBaru = terkini.stok + delta;
    if (stokBaru < 0) {
      showToast("Stok tidak boleh kurang dari 0.", "warning");
      return;
    }

    try {
      const updated = await api.updateInventaris(terkini.id, {
        ...terkini,
        stok: stokBaru,
      });

      const idx = state.semuaBarang.findIndex((b) => b.id === terkini.id);
      if (idx !== -1) state.semuaBarang[idx] = updated;

      const jenis = delta > 0 ? "Masuk" : "Keluar";
      const tanda = delta > 0 ? `+${delta}` : `${delta}`;
      const ket = delta > 0 ? "Penambahan cepat (+1)" : "Pemakaian cepat (-1)";
      await catatRiwayatServer(
        jenis,
        updated.nama,
        `${tanda} ${updated.satuan}`,
        `${stokBaru} ${updated.satuan}`,
        ket,
        updated.harga || 0
      );

      saveOfflineSnapshot();
      renderAll();
      showToast(`Stok "${updated.nama}" menjadi ${stokBaru} ${updated.satuan}.`, "success", {
        duration: 4000,
        actionText: "Urungkan",
        onAction: () => handleUndoStok(updated.id, -delta, `Undo ${ket.toLowerCase()}`),
      });
    } catch (error) {
      if (error.status === 401) {
        resetToLogin("Sesi berakhir. Silakan login kembali.");
        return;
      }
      showToast(error.message || "Gagal memperbarui stok.", "error");
    }
  });
}

function handleQuickRestock(barang) {
  if (!requireOnlineForMutation()) return;
  openEditModal(barang, "tambah", handleEditSubmit);
}

// Handler Simpan Edit Barang & Bulk Sesuaikan Stok
async function handleEditSubmit(payload) {
  if (!requireOnlineForMutation()) {
    throw new Error("Mode offline (baca-saja). Tidak dapat menyimpan perubahan.");
  }

  const duplikat = state.semuaBarang.find(
    (item) =>
      item.id !== payload.id &&
      item.nama.trim().toLowerCase() === payload.nama.toLowerCase() &&
      item.satuan.trim().toLowerCase() === payload.satuan.toLowerCase()
  );
  if (duplikat) {
    throw new Error(
      `Barang "${payload.nama}" dengan satuan ${payload.satuan} sudah ada di inventaris.`
    );
  }

  const updated = await api.updateInventaris(payload.id, {
    nama: payload.nama,
    kategori: payload.kategori,
    satuan: payload.satuan,
    harga: payload.harga,
    expiredDate: payload.expiredDate,
    supplier: payload.supplier,
    stok: payload.stok,
    prioritas: payload.prioritas,
  });

  const { selisihStok, keterangan, barangLama } = payload;
  const hargaSnap = Number(updated.harga) || 0;

  if (selisihStok > 0) {
    await catatRiwayatServer(
      "Masuk",
      updated.nama,
      `+${selisihStok} ${updated.satuan}`,
      `${updated.stok} ${updated.satuan}`,
      keterangan || "Restock / penyesuaian massal",
      hargaSnap
    );
  } else if (selisihStok < 0) {
    await catatRiwayatServer(
      "Keluar",
      updated.nama,
      `${selisihStok} ${updated.satuan}`,
      `${updated.stok} ${updated.satuan}`,
      keterangan || "Penggunaan / pengurangan massal",
      hargaSnap
    );
  } else {
    const detailBerubah =
      barangLama.nama !== updated.nama ||
      barangLama.kategori !== updated.kategori ||
      barangLama.satuan !== updated.satuan ||
      (Number(barangLama.harga) || 0) !== hargaSnap ||
      String(barangLama.expiredDate || "") !== String(updated.expiredDate || "") ||
      String(barangLama.supplier || "") !== String(updated.supplier || "") ||
      barangLama.prioritas !== updated.prioritas;
    if (detailBerubah) {
      await catatRiwayatServer(
        "Edit",
        updated.nama,
        "0",
        `${updated.stok} ${updated.satuan}`,
        keterangan || "Perubahan detail barang",
        hargaSnap
      );
    }
  }

  await muatSemuaDataAkun();

  if (selisihStok !== 0) {
    const labelDelta = selisihStok > 0 ? `+${selisihStok}` : `${selisihStok}`;
    showToast(
      `Stok "${updated.nama}" (${labelDelta} ${updated.satuan}) disimpan.`,
      "success",
      {
        duration: 4000,
        actionText: "Urungkan",
        onAction: () => handleUndoStok(updated.id, -selisihStok, "Undo penyesuaian stok / restock"),
      }
    );
  } else {
    showToast(`Perubahan pada "${updated.nama}" berhasil disimpan.`, "success");
  }
}

// Handler Hapus Barang (Custom Modal)
async function handleDeleteBarang(barang) {
  if (!requireOnlineForMutation()) return;
  const yakin = await showConfirmModal({
    title: "Hapus Barang",
    message: `Apakah Anda yakin ingin menghapus "${barang.nama}" (${barang.stok} ${barang.satuan}) dari inventaris? Tindakan ini tidak dapat dibatalkan.`,
    confirmText: "Ya, Hapus",
    danger: true,
  });
  if (!yakin) return;

  try {
    await api.deleteInventaris(barang.id);
    await catatRiwayatServer(
      "Hapus",
      barang.nama,
      `-${barang.stok} ${barang.satuan}`,
      `0 ${barang.satuan}`,
      "Barang dihapus dari inventaris",
      barang.harga || 0
    );
    showToast(`"${barang.nama}" berhasil dihapus.`, "success");
    await muatSemuaDataAkun();
  } catch (error) {
    if (error.status === 401) {
      resetToLogin("Sesi berakhir. Silakan login kembali.");
      return;
    }
    showToast(error.message || "Gagal menghapus barang.", "error");
  }
}

// Ekspor CSV (tetap berfungsi dalam mode offline dari snapshot!)
function handleEksporInventarisTerfilter() {
  const data = getFilteredSortedBarang();
  if (data.length === 0) {
    showToast("Tidak ada data terfilter untuk diekspor.", "warning");
    return;
  }

  const rows = [
    "Nama Barang,Kategori,Satuan,Harga Satuan (Rp),Jumlah Stok,Nilai Stok (Rp),Status,Prioritas,Tanggal Kedaluwarsa,Supplier",
  ];
  data.forEach((item) => {
    const harga = Number(item.harga) || 0;
    const nilaiStok = harga * Number(item.stok);
    const status = getStatusStok(item.stok).label;
    rows.push(
      [
        escapeCsv(item.nama),
        escapeCsv(item.kategori),
        escapeCsv(item.satuan),
        harga,
        item.stok,
        nilaiStok,
        escapeCsv(status),
        escapeCsv(item.prioritas ? "Ya" : "Tidak"),
        escapeCsv(item.expiredDate || ""),
        escapeCsv(item.supplier || ""),
      ].join(",")
    );
  });

  downloadCSV("inventaris-terfilter.csv", rows);
  showToast(`Berhasil mengekspor ${data.length} barang terfilter.`, "success");
}

function handleEksporLaporanLengkap() {
  if (state.semuaBarang.length === 0) {
    showToast("Belum ada data inventaris untuk laporan.", "warning");
    return;
  }

  const { batasAman } = state.pengaturan;
  const totalSku = state.semuaBarang.length;
  const totalUnit = state.semuaBarang.reduce((acc, b) => acc + Number(b.stok), 0);
  const aman = state.semuaBarang.filter((b) => getStatusStok(b.stok).key === "aman").length;
  const sedang = state.semuaBarang.filter((b) => getStatusStok(b.stok).key === "sedang").length;
  const menipis = state.semuaBarang.filter((b) => getStatusStok(b.stok).key === "menipis").length;
  const totalAset = state.semuaBarang.reduce(
    (acc, b) => acc + Number(b.stok) * (Number(b.harga) || 0),
    0
  );
  const estimasiRestock = state.semuaBarang
    .filter((b) => b.stok < batasAman)
    .reduce((acc, b) => acc + (batasAman - Number(b.stok)) * (Number(b.harga) || 0), 0);

  const rows = [
    `LAPORAN RINGKASAN INVENTARIS - ${escapeCsv(state.pengaturan.namaUsaha)}`,
    `Tanggal Ekspor,${escapeCsv(formatWaktuSekarang())}`,
    `Operator,${escapeCsv(state.pengaturan.namaPengguna)}`,
    "",
    "RINGKASAN STATISTIK,NILAI",
    `Total Jenis SKU,${totalSku}`,
    `Total Unit Stok,${totalUnit}`,
    `Stok Aman,${aman}`,
    `Stok Sedang,${sedang}`,
    `Stok Menipis,${menipis}`,
    `Total Nilai Aset Gudang (Rp),${totalAset}`,
    `Estimasi Biaya Restock (Rp),${estimasiRestock}`,
    "",
    "REKAP PER KATEGORI,JUMLAH JENIS,TOTAL UNIT,NILAI ASET (Rp)",
  ];

  const katDaftar = [...(state.pengaturan.kategoriList || ["Bahan Baku", "Produk Jadi", "Kemasan"])];
  state.semuaBarang.forEach((b) => {
    if (b.kategori && !katDaftar.some((k) => k.toLowerCase() === b.kategori.toLowerCase())) {
      katDaftar.push(b.kategori);
    }
  });
  katDaftar.forEach((kat) => {
    const items = state.semuaBarang.filter(
      (b) => String(b.kategori || "").toLowerCase() === kat.toLowerCase()
    );
    const units = items.reduce((acc, b) => acc + Number(b.stok), 0);
    const nilaiKat = items.reduce((acc, b) => acc + Number(b.stok) * (Number(b.harga) || 0), 0);
    rows.push(`${escapeCsv(kat)},${items.length},${units},${nilaiKat}`);
  });

  rows.push(
    "",
    "DETAIL SELURUH INVENTARIS",
    "Nama Barang,Kategori,Satuan,Harga Satuan (Rp),Jumlah Stok,Nilai Stok (Rp),Status,Prioritas,Tanggal Kedaluwarsa,Supplier"
  );
  state.semuaBarang.forEach((item) => {
    const harga = Number(item.harga) || 0;
    const nilaiStok = harga * Number(item.stok);
    rows.push(
      [
        escapeCsv(item.nama),
        escapeCsv(item.kategori),
        escapeCsv(item.satuan),
        harga,
        item.stok,
        nilaiStok,
        escapeCsv(getStatusStok(item.stok).label),
        escapeCsv(item.prioritas ? "Ya" : "Tidak"),
        escapeCsv(item.expiredDate || ""),
        escapeCsv(item.supplier || ""),
      ].join(",")
    );
  });

  downloadCSV("laporan-ringkasan-gudangku.csv", rows);
  showToast("Laporan lengkap berhasil diunduh (CSV).", "success");
}

// Handler Simpan Pengaturan ke Backend
async function handleSimpanPengaturan(event) {
  event.preventDefault();
  if (!requireOnlineForMutation()) return;

  const namaPengguna = document.getElementById("set-nama-pengguna").value.trim();
  const namaUsaha = document.getElementById("set-nama-usaha").value.trim();
  const batasMenipis = Number(document.getElementById("set-batas-menipis").value);
  const batasAman = Number(document.getElementById("set-batas-aman").value);

  if (batasMenipis < 1 || batasAman <= batasMenipis) {
    showToast("Batas Stok Aman harus lebih besar dari Batas Stok Menipis.", "warning");
    return;
  }

  try {
    state.pengaturan = await api.savePengaturan({
      namaPengguna,
      namaUsaha,
      batasMenipis,
      batasAman,
      kategoriList: state.pengaturan.kategoriList,
      satuanList: state.pengaturan.satuanList,
    });
    state.akunAktif.namaLengkap = state.pengaturan.namaPengguna;
    state.akunAktif.namaUsaha = state.pengaturan.namaUsaha;
    saveOfflineSnapshot();
    renderAll();
    showToast("Pengaturan berhasil disimpan ke server.", "success");
  } catch (error) {
    if (error.status === 401) {
      resetToLogin("Sesi berakhir. Silakan login kembali.");
      return;
    }
    showToast(error.message || "Gagal menyimpan pengaturan.", "error");
  }
}

// Handler Ubah Password (PUT /api/password)
async function handleChangePassword(event) {
  event.preventDefault();
  if (!requireOnlineForMutation()) return;

  const currentPassword = document.getElementById("pass-current").value;
  const newPassword = document.getElementById("pass-new").value;
  const confirmPassword = document.getElementById("pass-confirm").value;

  if (newPassword.length < 6) {
    showToast("Password baru minimal 6 karakter.", "warning");
    return;
  }
  if (newPassword !== confirmPassword) {
    showToast("Konfirmasi password baru tidak cocok.", "warning");
    return;
  }

  try {
    await api.changePasswordApi({ currentPassword, newPassword });
    document.getElementById("form-password").reset();
    showToast("Password berhasil diperbarui.", "success");
  } catch (error) {
    showToast(error.message || "Gagal mengubah password.", "error");
  }
}

// =========================================================
// IMPOR CSV (TEMPLATE, PARSING, PRATINJAU, & BULK IMPORT)
// =========================================================
function handleDownloadTemplateCsv() {
  const katDefault = state.pengaturan.kategoriList[0] || "Bahan Baku";
  const katKedua = state.pengaturan.kategoriList[1] || katDefault;
  const satDefault = state.pengaturan.satuanList[0] || "Pcs";
  const satKedua = state.pengaturan.satuanList[1] || satDefault;

  const rows = [
    "nama,kategori,stok,satuan,harga,prioritas,expiredDate,supplier",
    `${escapeCsv("Susu Bubuk Full Cream")},${escapeCsv(katDefault)},12,${escapeCsv(satKedua)},48000,Ya,2027-06-30,${escapeCsv("CV Sumber Makmur")}`,
    `${escapeCsv("Paper Cup 12oz")},${escapeCsv(katKedua)},50,${escapeCsv(satDefault)},650,Tidak,,${escapeCsv("Toko Kemasan Jaya")}`,
  ];
  downloadCSV("template-impor-gudangku.csv", rows);
  showToast("Template CSV berhasil diunduh.", "success");
}

function isValidIsoDate(teks) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(teks)) return false;
  const [y, m, d] = teks.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

async function handleParseImportFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const matrix = parseCsvText(text);
    if (matrix.length < 2) {
      renderImportPreview([], [
        { _line: 1, nama: "", _error: "File harus berisi baris header dan minimal 1 baris data." },
      ]);
      return;
    }

    const headers = matrix[0].map((h) => h.trim().toLowerCase());
    const idxOf = (key) => headers.indexOf(key.toLowerCase());

    const iNama = idxOf("nama");
    const iKat = idxOf("kategori");
    const iStok = idxOf("stok");
    const iSat = idxOf("satuan");
    const iHarga = idxOf("harga");
    const iPrio = idxOf("prioritas");
    const iExp = idxOf("expireddate");
    const iSup = idxOf("supplier");

    if (iNama === -1 || iStok === -1) {
      renderImportPreview([], [
        { _line: 1, nama: "", _error: 'Header wajib memuat minimal kolom "nama" dan "stok".' },
      ]);
      return;
    }

    const validRows = [];
    const errorRows = [];
    const defaultKat = state.pengaturan.kategoriList[0] || "Bahan Baku";
    const defaultSat = state.pengaturan.satuanList[0] || "Pcs";

    const matchOption = (rawVal, list, fallback) => {
      const cleaned = String(rawVal || "").trim();
      if (!cleaned) return fallback;
      const found = list.find((opt) => opt.toLowerCase() === cleaned.toLowerCase());
      return found || cleaned;
    };

    const seenInFile = new Set();

    for (let r = 1; r < matrix.length; r += 1) {
      const cells = matrix[r];
      const lineNo = r + 1;
      const nama = String(cells[iNama] || "").trim();
      const rawStok = String(cells[iStok] || "").trim();
      const rawHarga = iHarga !== -1 ? String(cells[iHarga] || "").trim() : "";
      const rawExp = iExp !== -1 ? String(cells[iExp] || "").trim() : "";
      const supplier = iSup !== -1 ? String(cells[iSup] || "").trim() : "";
      const kategori = matchOption(
        iKat !== -1 ? cells[iKat] : "",
        state.pengaturan.kategoriList,
        defaultKat
      );
      const satuan = matchOption(
        iSat !== -1 ? cells[iSat] : "",
        state.pengaturan.satuanList,
        defaultSat
      );
      const rawPrio = iPrio !== -1 ? String(cells[iPrio] || "").trim().toLowerCase() : "";
      const prioritas = ["ya", "yes", "true", "1"].includes(rawPrio);

      const errors = [];
      if (!nama) errors.push("Nama barang kosong");

      const stokNum = Number(rawStok);
      if (rawStok === "" || Number.isNaN(stokNum) || !Number.isFinite(stokNum) || stokNum < 0) {
        errors.push("Stok harus angka >= 0");
      }

      let hargaNum = 0;
      if (rawHarga !== "") {
        hargaNum = Number(rawHarga);
        if (Number.isNaN(hargaNum) || !Number.isFinite(hargaNum) || hargaNum < 0) {
          errors.push("Harga harus angka >= 0");
        }
      }

      if (rawExp && !isValidIsoDate(rawExp)) {
        errors.push("Format expiredDate harus YYYY-MM-DD");
      }

      if (errors.length > 0) {
        errorRows.push({ _line: lineNo, nama, _error: errors.join("; ") });
        continue;
      }

      const key = `${nama.toLowerCase()}::${satuan.toLowerCase()}`;
      const existing = state.semuaBarang.find(
        (b) => `${b.nama.trim().toLowerCase()}::${b.satuan.trim().toLowerCase()}` === key
      );

      let note = "Barang baru";
      if (existing) {
        note = `Gabung ke stok lama (${existing.stok} + ${Math.floor(stokNum)})`;
      } else if (seenInFile.has(key)) {
        note = "Digabung dengan baris sebelumnya di CSV";
      }
      seenInFile.add(key);

      validRows.push({
        _line: lineNo,
        _note: note,
        nama,
        kategori,
        stok: Math.floor(stokNum),
        satuan,
        harga: Math.floor(hargaNum),
        prioritas,
        expiredDate: rawExp,
        supplier,
      });
    }

    renderImportPreview(validRows, errorRows);
  } catch (error) {
    console.error("Gagal membaca file CSV:", error);
    renderImportPreview([], [
      { _line: 1, nama: "", _error: "Gagal membaca isi file CSV." },
    ]);
  }
}

async function handleConfirmImport(validRows) {
  if (!requireOnlineForMutation()) {
    throw new Error("Mode offline");
  }
  const payload = validRows.map(({ _line, _note, ...item }) => item);
  try {
    const res = await api.importInventarisBulk(payload);
    const totalUnitMasuk = payload.reduce((acc, item) => acc + (Number(item.stok) || 0), 0);

    await catatRiwayatServer(
      "Masuk",
      `Impor CSV (${res.total} SKU)`,
      `+${totalUnitMasuk} unit`,
      `${res.added} baru`,
      `Impor CSV: +${res.added} baru, ${res.merged} digabung${
        res.skipped > 0 ? `, ${res.skipped} dilewati` : ""
      }`,
      0
    );

    await muatSemuaDataAkun();
    showToast(
      `Impor selesai: ${res.added} baru, ${res.merged} digabung${
        res.skipped > 0 ? `, ${res.skipped} dilewati` : ""
      }.`,
      "success"
    );
  } catch (error) {
    showToast(error.message || "Gagal mengimpor CSV.", "error");
    throw error;
  }
}

// =========================================================
// KATEGORI & SATUAN KUSTOM (PENGATURAN)
// =========================================================
async function persistCustomLists(nextKategoriList, nextSatuanList, successMsg) {
  if (!requireOnlineForMutation()) return;
  try {
    state.pengaturan = await api.savePengaturan({
      ...state.pengaturan,
      kategoriList: nextKategoriList,
      satuanList: nextSatuanList,
    });
    saveOfflineSnapshot();
    renderAll();
    showToast(successMsg, "success");
  } catch (error) {
    showToast(error.message || "Gagal menyimpan daftar kustom.", "error");
  }
}

async function handleAddKategori() {
  if (!requireOnlineForMutation()) return;
  const input = document.getElementById("input-kategori-baru");
  const nilai = input.value.trim();
  if (!nilai) {
    showToast("Masukkan nama kategori terlebih dahulu.", "warning");
    return;
  }

  const list = state.pengaturan.kategoriList || [];
  if (list.some((k) => k.toLowerCase() === nilai.toLowerCase())) {
    showToast(`Kategori "${nilai}" sudah ada.`, "warning");
    return;
  }

  input.value = "";
  await persistCustomLists(
    [...list, nilai],
    state.pengaturan.satuanList,
    `Kategori "${nilai}" ditambahkan.`
  );
}

async function handleAddSatuan() {
  if (!requireOnlineForMutation()) return;
  const input = document.getElementById("input-satuan-baru");
  const nilai = input.value.trim();
  if (!nilai) {
    showToast("Masukkan nama satuan terlebih dahulu.", "warning");
    return;
  }

  const list = state.pengaturan.satuanList || [];
  if (list.some((s) => s.toLowerCase() === nilai.toLowerCase())) {
    showToast(`Satuan "${nilai}" sudah ada.`, "warning");
    return;
  }

  input.value = "";
  await persistCustomLists(
    state.pengaturan.kategoriList,
    [...list, nilai],
    `Satuan "${nilai}" ditambahkan.`
  );
}

async function handleRemoveKategori(kat) {
  if (!requireOnlineForMutation()) return;
  const list = state.pengaturan.kategoriList || [];
  if (list.length <= 1) {
    showToast("Minimal harus tersisa 1 kategori.", "warning");
    return;
  }

  const dipakai = state.semuaBarang.filter(
    (b) => String(b.kategori || "").toLowerCase() === kat.toLowerCase()
  ).length;

  if (dipakai > 0) {
    const yakin = await showConfirmModal({
      title: "Kategori Masih Digunakan",
      message: `Kategori "${kat}" masih dipakai oleh ${dipakai} barang aktif. Menghapusnya hanya menghilangkan opsi dari dropdown (data barang lama tetap tersimpan). Lanjutkan?`,
      confirmText: "Ya, Hapus",
      danger: true,
    });
    if (!yakin) return;
  }

  const next = list.filter((k) => k !== kat);
  await persistCustomLists(next, state.pengaturan.satuanList, `Kategori "${kat}" dihapus.`);
}

async function handleRemoveSatuan(sat) {
  if (!requireOnlineForMutation()) return;
  const list = state.pengaturan.satuanList || [];
  if (list.length <= 1) {
    showToast("Minimal harus tersisa 1 satuan.", "warning");
    return;
  }

  const dipakai = state.semuaBarang.filter(
    (b) => String(b.satuan || "").toLowerCase() === sat.toLowerCase()
  ).length;

  if (dipakai > 0) {
    const yakin = await showConfirmModal({
      title: "Satuan Masih Digunakan",
      message: `Satuan "${sat}" masih dipakai oleh ${dipakai} barang aktif. Menghapusnya hanya menghilangkan opsi dari dropdown (data barang lama tetap tersimpan). Lanjutkan?`,
      confirmText: "Ya, Hapus",
      danger: true,
    });
    if (!yakin) return;
  }

  const next = list.filter((s) => s !== sat);
  await persistCustomLists(state.pengaturan.kategoriList, next, `Satuan "${sat}" dihapus.`);
}

async function handleResetPengaturan() {
  if (!requireOnlineForMutation()) return;
  const yakin = await showConfirmModal({
    title: "Reset Ambang Batas Default",
    message: "Kembalikan Batas Stok Menipis ke 5 dan Batas Stok Aman ke 10?",
    confirmText: "Ya, Reset",
    danger: false,
  });
  if (!yakin) return;

  document.getElementById("set-batas-menipis").value = "5";
  document.getElementById("set-batas-aman").value = "10";
  document.getElementById("form-pengaturan").requestSubmit();
}

function bindThresholdInputs() {
  const numMenipis = document.getElementById("set-batas-menipis");
  const rngMenipis = document.getElementById("range-batas-menipis");
  const numAman = document.getElementById("set-batas-aman");
  const rngAman = document.getElementById("range-batas-aman");

  const syncPreview = () => {
    renderPengaturanPreview(Number(numMenipis.value) || 1, Number(numAman.value) || 2);
  };

  rngMenipis.addEventListener("input", () => {
    numMenipis.value = rngMenipis.value;
    syncPreview();
  });
  numMenipis.addEventListener("input", () => {
    rngMenipis.value = Math.min(30, Number(numMenipis.value) || 1);
    syncPreview();
  });
  rngAman.addEventListener("input", () => {
    numAman.value = rngAman.value;
    syncPreview();
  });
  numAman.addEventListener("input", () => {
    rngAman.value = Math.min(50, Number(numAman.value) || 2);
    syncPreview();
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("Service Worker tidak dapat didaftarkan:", err);
    });
  }
}

function bindEvents() {
  // Tabs Login / Register
  tabLogin.addEventListener("click", () => setAuthTab("login"));
  tabRegister.addEventListener("click", () => setAuthTab("register"));
  formLogin.addEventListener("submit", handleLoginSubmit);
  formRegister.addEventListener("submit", handleRegisterSubmit);
  document.getElementById("btn-toggle-pass").addEventListener("click", () => {
    inputLoginPass.type = inputLoginPass.type === "password" ? "text" : "password";
  });
  document.getElementById("btn-logout").addEventListener("click", handleLogout);
  document.getElementById("btn-reconnect").addEventListener("click", handleReconnect);
  window.addEventListener("online", () => {
    if (state.akunAktif && state.isOffline) {
      handleReconnect();
    }
  });

  // Navigasi Sidebar & Mobile Drawer
  navLinks.forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      navigateTo(link.dataset.menu);
    });
  });
  document.getElementById("btn-open-sidebar").addEventListener("click", openMobileDrawer);
  document.getElementById("btn-close-sidebar").addEventListener("click", closeMobileDrawer);
  document.getElementById("sidebar-backdrop").addEventListener("click", closeMobileDrawer);

  // Dashboard KPI klik -> lompat ke Inventaris dengan filter status otomatis
  document.querySelectorAll("[data-kpi-filter]").forEach((card) => {
    const go = () => navigateTo("inventaris", card.dataset.kpiFilter);
    card.addEventListener("click", go);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        go();
      }
    });
  });

  document.getElementById("btn-lihat-inventaris").addEventListener("click", () => navigateTo("inventaris", ""));
  document.getElementById("btn-dash-all-menipis").addEventListener("click", () => navigateTo("inventaris", "menipis"));
  document.getElementById("btn-dash-all-riwayat").addEventListener("click", () => navigateTo("riwayat"));
  document.getElementById("btn-inv-tambah").addEventListener("click", () => {
    if (!requireOnlineForMutation()) return;
    navigateTo("dashboard");
    document.getElementById("nama-barang").focus();
  });

  // Form Tambah Barang
  document.getElementById("form-barang").addEventListener("submit", handleTambahBarang);

  // Toolbar Inventaris
  const triggerFilter = () => {
    state.filter.cari = document.getElementById("cari-barang").value;
    state.filter.kategori = document.getElementById("filter-kategori").value;
    state.filter.satuan = document.getElementById("filter-satuan").value;
    state.filter.status = document.getElementById("filter-status").value;
    state.filter.sort = document.getElementById("sort-inventaris").value;
    state.pageInventaris = 1;
    renderInventaris({
      onStepStok: handleStepStok,
      onEdit: (barang) => {
        if (!requireOnlineForMutation()) return;
        openEditModal(barang, "tetap", handleEditSubmit);
      },
      onDelete: handleDeleteBarang,
    });
  };

  document.getElementById("cari-barang").addEventListener("input", triggerFilter);
  document.getElementById("filter-kategori").addEventListener("change", triggerFilter);
  document.getElementById("filter-satuan").addEventListener("change", triggerFilter);
  document.getElementById("filter-status").addEventListener("change", triggerFilter);
  document.getElementById("sort-inventaris").addEventListener("change", triggerFilter);
  document.getElementById("btn-reset-filter").addEventListener("click", () => {
    document.getElementById("cari-barang").value = "";
    document.getElementById("filter-kategori").value = "";
    document.getElementById("filter-satuan").value = "";
    document.getElementById("filter-status").value = "";
    document.getElementById("sort-inventaris").value = "stok-asc";
    triggerFilter();
  });

  document.getElementById("btn-refresh").addEventListener("click", async () => {
    const ok = await muatSemuaDataAkun({ fallbackToSnapshot: true });
    if (ok) showToast("Data inventaris diperbarui.", "success");
  });
  document.getElementById("btn-impor-csv").addEventListener("click", () => {
    if (!requireOnlineForMutation()) return;
    openImportModal(handleConfirmImport);
  });
  document.getElementById("import-file-input").addEventListener("change", handleParseImportFile);
  document.getElementById("btn-download-template").addEventListener("click", handleDownloadTemplateCsv);
  document.getElementById("btn-ekspor-filtered").addEventListener("click", handleEksporInventarisTerfilter);
  document.getElementById("btn-cetak-laporan").addEventListener("click", () => window.print());
  document.getElementById("btn-ekspor-laporan").addEventListener("click", handleEksporLaporanLengkap);

  // Riwayat Filter & Bersihkan
  document.getElementById("filter-riwayat").addEventListener("change", (e) => {
    state.filterRiwayat = e.target.value;
    state.pageRiwayat = 1;
    renderRiwayat();
  });
  document.getElementById("btn-hapus-riwayat").addEventListener("click", async () => {
    if (!requireOnlineForMutation()) return;
    if (state.daftarRiwayat.length === 0) {
      showToast("Riwayat sudah kosong.", "warning");
      return;
    }
    const yakin = await showConfirmModal({
      title: "Bersihkan Riwayat",
      message: "Hapus seluruh catatan log aktivitas stok untuk akun ini?",
      confirmText: "Bersihkan",
      danger: true,
    });
    if (!yakin) return;

    try {
      await api.clearRiwayat();
      state.daftarRiwayat = [];
      saveOfflineSnapshot();
      renderRiwayat();
      renderDashboard({ onQuickRestock: handleQuickRestock });
      showToast("Seluruh riwayat berhasil dibersihkan.", "success");
    } catch (error) {
      showToast(error.message || "Gagal membersihkan riwayat.", "error");
    }
  });

  // Pengaturan, Keamanan Password, Kategori/Satuan Kustom & Ping API
  document.getElementById("form-pengaturan").addEventListener("submit", handleSimpanPengaturan);
  document.getElementById("form-password").addEventListener("submit", handleChangePassword);
  document.getElementById("btn-reset-pengaturan").addEventListener("click", handleResetPengaturan);
  document.getElementById("btn-ping-api").addEventListener("click", () => cekKoneksiApi(true));
  document.getElementById("btn-tambah-kategori").addEventListener("click", handleAddKategori);
  document.getElementById("btn-tambah-satuan").addEventListener("click", handleAddSatuan);
  document.getElementById("input-kategori-baru").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAddKategori();
    }
  });
  document.getElementById("input-satuan-baru").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAddSatuan();
    }
  });
  bindThresholdInputs();
}

// Inisialisasi Aplikasi (cek token tersimpan -> online atau fallback offline read-only)
document.addEventListener("DOMContentLoaded", async () => {
  document.getElementById("topbar-date").textContent = formatTanggalHariIni();
  bindEvents();
  registerServiceWorker();
  await muatDaftarAkunDemo();

  const savedToken = localStorage.getItem(TOKEN_KEY);
  if (savedToken) {
    api.setAuthToken(savedToken);
    try {
      const me = await api.getMe();
      await masukAplikasi(me.akun, savedToken);
      return;
    } catch (error) {
      if (error.status === 401) {
        resetToLogin("");
        return;
      }
      // Network error / backend offline -> coba buka snapshot terakhir dalam mode read-only
      const snap = loadOfflineSnapshot();
      if (snap) {
        await masukAplikasi(snap.akunAktif, savedToken, { offlineSnapshot: snap });
        showToast("Mode Offline (Baca-Saja): Menampilkan snapshot terakhir.", "warning");
        return;
      }
    }
  }

  loginScreen.classList.remove("hidden");
  appLayout.classList.add("hidden");
});
