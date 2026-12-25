// Modul Komponen UI: Toast, Custom Modal, Mobile Drawer, Status Koneksi

const toastContainer = document.getElementById("toast-container");

// Menampilkan Toast Notification elegan (mendukung tombol aksi seperti Urungkan / Undo)
export function showToast(message, type = "success", options = {}) {
  const { duration = 3200, actionText = null, onAction = null } = options;

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;

  const textSpan = document.createElement("span");
  textSpan.textContent = message;
  toast.appendChild(textSpan);

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.25s";
    setTimeout(() => toast.remove(), 260);
  };

  const timerId = setTimeout(dismiss, duration);

  if (actionText && typeof onAction === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-action";
    btn.textContent = actionText;
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      clearTimeout(timerId);
      try {
        await onAction();
      } finally {
        dismiss();
      }
    });
    toast.appendChild(btn);
  }

  toastContainer.appendChild(toast);
}

// Custom Modal Konfirmasi (pengganti confirm() bawaan browser)
const modalConfirm = document.getElementById("modal-confirm");
const confirmTitle = document.getElementById("modal-confirm-title");
const confirmMessage = document.getElementById("modal-confirm-message");
const btnConfirmOk = document.getElementById("btn-confirm-ok");
const btnConfirmCancel = document.getElementById("btn-confirm-cancel");
const btnCloseConfirm = document.getElementById("btn-close-confirm");

let confirmResolver = null;

function closeConfirm(result) {
  modalConfirm.classList.add("hidden");
  if (confirmResolver) {
    confirmResolver(result);
    confirmResolver = null;
  }
}

btnConfirmOk.addEventListener("click", () => closeConfirm(true));
btnConfirmCancel.addEventListener("click", () => closeConfirm(false));
btnCloseConfirm.addEventListener("click", () => closeConfirm(false));
modalConfirm.addEventListener("click", (e) => {
  if (e.target === modalConfirm) closeConfirm(false);
});

export function showConfirmModal({
  title = "Konfirmasi",
  message = "Apakah Anda yakin?",
  confirmText = "Ya, Lanjutkan",
  danger = true,
}) {
  confirmTitle.textContent = title;
  confirmMessage.textContent = message;
  btnConfirmOk.textContent = confirmText;
  btnConfirmOk.className = danger ? "btn btn-terracotta btn-pill" : "btn btn-dark btn-pill";
  modalConfirm.classList.remove("hidden");

  return new Promise((resolve) => {
    confirmResolver = resolve;
  });
}

// Custom Modal Edit Barang & Sesuaikan Stok Massal (Bulk +/-)
const modalEdit = document.getElementById("modal-edit");
const formEdit = document.getElementById("form-edit-barang");
const editId = document.getElementById("edit-id");
const editNama = document.getElementById("edit-nama");
const editKategori = document.getElementById("edit-kategori");
const editSatuan = document.getElementById("edit-satuan");
const editHarga = document.getElementById("edit-harga");
const editExpired = document.getElementById("edit-expired");
const editSupplier = document.getElementById("edit-supplier");
const editStokSekarang = document.getElementById("edit-stok-sekarang");
const editModeStok = document.getElementById("edit-mode-stok");
const editNilaiStok = document.getElementById("edit-nilai-stok");
const editKeterangan = document.getElementById("edit-keterangan");
const editPrioritas = document.getElementById("edit-prioritas");
const editErrorMsg = document.getElementById("edit-error-msg");
const modalEditTitle = document.getElementById("modal-edit-title");

let currentEditItem = null;
let onEditSubmitHandler = null;

function closeEditModal() {
  modalEdit.classList.add("hidden");
  editErrorMsg.textContent = "";
  currentEditItem = null;
}

document.getElementById("btn-close-edit").addEventListener("click", closeEditModal);
document.getElementById("btn-cancel-edit").addEventListener("click", closeEditModal);
modalEdit.addEventListener("click", (e) => {
  if (e.target === modalEdit) closeEditModal();
});

editModeStok.addEventListener("change", () => {
  const mode = editModeStok.value;
  editNilaiStok.disabled = mode === "tetap";
  if (mode === "tetap") {
    editNilaiStok.value = "0";
  } else if (mode === "set" && currentEditItem) {
    editNilaiStok.value = String(currentEditItem.stok);
  } else if (Number(editNilaiStok.value) <= 0) {
    editNilaiStok.value = "10";
  }
});

formEdit.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentEditItem || !onEditSubmitHandler) return;
  editErrorMsg.textContent = "";

  const mode = editModeStok.value;
  const nilai = Math.max(0, Number(editNilaiStok.value) || 0);
  let stokBaru = currentEditItem.stok;

  if (mode === "tambah") stokBaru = currentEditItem.stok + nilai;
  else if (mode === "kurang") stokBaru = currentEditItem.stok - nilai;
  else if (mode === "set") stokBaru = nilai;

  if (stokBaru < 0) {
    editErrorMsg.textContent = "Jumlah pengurangan melebihi stok yang tersedia.";
    return;
  }

  const payload = {
    id: currentEditItem.id,
    nama: editNama.value.trim(),
    kategori: editKategori.value,
    satuan: editSatuan.value,
    harga: Math.max(0, Number(editHarga.value) || 0),
    expiredDate: editExpired.value.trim(),
    supplier: editSupplier.value.trim(),
    stok: stokBaru,
    prioritas: editPrioritas.checked,
    modeStok: mode,
    selisihStok: stokBaru - currentEditItem.stok,
    keterangan: editKeterangan.value.trim(),
    barangLama: currentEditItem,
  };

  try {
    await onEditSubmitHandler(payload);
    closeEditModal();
  } catch (error) {
    // Tampilkan pesan error (mis. 409 duplikat) di dalam modal tanpa menutupnya
    editErrorMsg.textContent = error.message || "Gagal menyimpan perubahan barang.";
  }
});

export function openEditModal(barang, defaultMode = "tetap", onSubmit) {
  currentEditItem = barang;
  onEditSubmitHandler = onSubmit;
  editErrorMsg.textContent = "";

  modalEditTitle.textContent =
    defaultMode === "tambah" ? `Restock Cepat: ${barang.nama}` : "Edit Barang & Sesuaikan Stok";
  editId.value = String(barang.id);
  editNama.value = barang.nama;
  editKategori.value = barang.kategori;
  editSatuan.value = barang.satuan;
  editHarga.value = String(Math.max(0, Number(barang.harga) || 0));
  editExpired.value = String(barang.expiredDate || "");
  editSupplier.value = String(barang.supplier || "");
  editStokSekarang.textContent = `${barang.stok} ${barang.satuan}`;
  editPrioritas.checked = Boolean(barang.prioritas);
  editKeterangan.value = "";

  editModeStok.value = defaultMode;
  editNilaiStok.disabled = defaultMode === "tetap";
  editNilaiStok.value = defaultMode === "tambah" ? "10" : "0";

  modalEdit.classList.remove("hidden");
  if (defaultMode === "tambah") {
    editNilaiStok.focus();
  } else {
    editNama.focus();
  }
}

// Mobile Sidebar Drawer
const sidebar = document.getElementById("sidebar");
const backdrop = document.getElementById("sidebar-backdrop");

export function openMobileDrawer() {
  sidebar.classList.add("open");
  backdrop.classList.remove("hidden");
}

export function closeMobileDrawer() {
  sidebar.classList.remove("open");
  backdrop.classList.add("hidden");
}

// Indikator Status Koneksi Backend (Sidebar & Halaman Pengaturan)
export function updateConnectionUI(isOnline, latencyMs = null) {
  const pill = document.getElementById("api-status-pill");
  const label = document.getElementById("api-status-label");
  const meta = document.getElementById("api-status-meta");
  const pingResult = document.getElementById("ping-result");

  pill.classList.remove("status-checking", "status-online", "status-offline");

  if (isOnline) {
    pill.classList.add("status-online");
    pill.title = latencyMs ? `Backend Online (${latencyMs} ms)` : "Backend Online";
    label.textContent = "Online";
    meta.textContent = latencyMs ? `Terhubung • ${latencyMs} ms` : "localhost:8080";
    if (pingResult) {
      pingResult.innerHTML = `<span class="legend-dot-item"><span class="dot dot-forest"></span>Terhubung${
        latencyMs ? ` • ${latencyMs} ms` : ""
      }</span>`;
    }
  } else {
    pill.classList.add("status-offline");
    pill.title = "Backend Offline — periksa server.py";
    label.textContent = "Offline";
    meta.textContent = "Periksa server.py";
    if (pingResult) {
      pingResult.innerHTML =
        '<span class="legend-dot-item"><span class="dot dot-terracotta"></span>Offline</span>';
    }
  }
}

// Mengatur tampilan Mode Offline Read-Only (banner + nonaktifkan kontrol mutasi)
export function setOfflineModeUI(isOffline, savedAt = null) {
  document.body.classList.toggle("offline-mode", Boolean(isOffline));

  const banner = document.getElementById("offline-banner");
  const timeEl = document.getElementById("offline-banner-time");
  if (banner) {
    banner.classList.toggle("hidden", !isOffline);
  }
  if (timeEl) {
    timeEl.textContent = savedAt ? `(${savedAt})` : "";
  }

  const staticMutatingSelectors = [
    '#form-barang button[type="submit"]',
    '#form-pengaturan button[type="submit"]',
    '#form-password button[type="submit"]',
    "#btn-reset-pengaturan",
    "#btn-tambah-kategori",
    "#btn-tambah-satuan",
    "#btn-impor-csv",
    "#btn-hapus-riwayat",
    "#btn-inv-tambah",
  ];

  staticMutatingSelectors.forEach((selector) => {
    const el = document.querySelector(selector);
    if (el) el.disabled = Boolean(isOffline);
  });
}

// Helper Pagination UI (digunakan di Inventaris & Riwayat)
export function renderPagination(container, currentPage, totalPages, onPageChange) {
  container.innerHTML = "";
  if (totalPages <= 1) return;

  const makeBtn = (label, page, disabled = false, active = false) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = active ? "page-btn active" : "page-btn";
    btn.textContent = label;
    btn.disabled = disabled;
    btn.addEventListener("click", () => onPageChange(page));
    return btn;
  };

  container.appendChild(makeBtn("‹", currentPage - 1, currentPage <= 1));
  for (let p = 1; p <= totalPages; p += 1) {
    container.appendChild(makeBtn(String(p), p, false, p === currentPage));
  }
  container.appendChild(makeBtn("›", currentPage + 1, currentPage >= totalPages));
}

// Custom Modal Impor CSV
const modalImport = document.getElementById("modal-import");
const importFileInput = document.getElementById("import-file-input");
const importSummary = document.getElementById("import-summary");
const importPreviewTbody = document.getElementById("import-preview-tbody");
const btnConfirmImport = document.getElementById("btn-confirm-import");

let onConfirmImportHandler = null;
let pendingValidRows = [];

export function closeImportModal() {
  modalImport.classList.add("hidden");
  importFileInput.value = "";
  pendingValidRows = [];
  btnConfirmImport.disabled = true;
}

document.getElementById("btn-close-import").addEventListener("click", closeImportModal);
document.getElementById("btn-cancel-import").addEventListener("click", closeImportModal);
modalImport.addEventListener("click", (e) => {
  if (e.target === modalImport) closeImportModal();
});

btnConfirmImport.addEventListener("click", async () => {
  if (!onConfirmImportHandler || pendingValidRows.length === 0) return;
  btnConfirmImport.disabled = true;
  try {
    await onConfirmImportHandler(pendingValidRows);
    closeImportModal();
  } catch {
    btnConfirmImport.disabled = false;
  }
});

export function openImportModal(onConfirm) {
  onConfirmImportHandler = onConfirm;
  pendingValidRows = [];
  importFileInput.value = "";
  importSummary.textContent = "Pilih file CSV untuk melihat pratinjau validasi sebelum diimpor.";
  importPreviewTbody.innerHTML =
    '<tr><td colspan="5" class="empty-row">Belum ada file dipilih.</td></tr>';
  btnConfirmImport.disabled = true;
  modalImport.classList.remove("hidden");
}

export function renderImportPreview(validRows, errorRows) {
  pendingValidRows = validRows;
  importPreviewTbody.innerHTML = "";

  const total = validRows.length + errorRows.length;
  if (total === 0) {
    importSummary.textContent = "File CSV tidak memiliki baris data.";
    importPreviewTbody.innerHTML =
      '<tr><td colspan="5" class="empty-row">Tidak ada baris data ditemukan.</td></tr>';
    btnConfirmImport.disabled = true;
    return;
  }

  importSummary.textContent = `Ditemukan ${total} baris: ${validRows.length} valid, ${errorRows.length} bermasalah.`;
  btnConfirmImport.disabled = validRows.length === 0;
  btnConfirmImport.textContent =
    validRows.length > 0 ? `Impor ${validRows.length} Barang` : "Konfirmasi Impor";

  const combined = [
    ...validRows.map((item) => ({ ...item, _ok: true })),
    ...errorRows.map((item) => ({ ...item, _ok: false })),
  ].sort((a, b) => a._line - b._line);

  combined.forEach((row) => {
    const tr = document.createElement("tr");
    if (!row._ok) tr.className = "import-row-error";

    const tdLine = document.createElement("td");
    tdLine.className = "tabular";
    tdLine.textContent = `#${row._line}`;

    const tdStatus = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = row._ok ? "status-badge status-aman" : "status-badge status-menipis";
    badge.textContent = row._ok ? "Valid" : "Error";
    tdStatus.appendChild(badge);

    const tdNama = document.createElement("td");
    tdNama.textContent = row.nama || "(Kosong)";
    if (row._ok && (row.kategori || row.supplier)) {
      const sub = document.createElement("span");
      sub.className = "item-sub-meta";
      const parts = [row.kategori];
      if (row.supplier) parts.push(row.supplier);
      if (row.expiredDate) parts.push(`Exp: ${row.expiredDate}`);
      sub.textContent = parts.join(" • ");
      tdNama.appendChild(sub);
    }

    const tdStok = document.createElement("td");
    tdStok.className = "tabular";
    tdStok.textContent = row._ok ? `${row.stok} ${row.satuan}` : "—";

    const tdNote = document.createElement("td");
    tdNote.textContent = row._ok
      ? row._note || "Siap diimpor"
      : row._error || "Data tidak valid";

    tr.append(tdLine, tdStatus, tdNama, tdStok, tdNote);
    importPreviewTbody.appendChild(tr);
  });
}
