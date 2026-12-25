// Modul Render Halaman v3.0 — Warm Organic Editorial (Anti-Boxy)
import {
  state,
  ITEMS_PER_PAGE,
  getInisial,
  getAvatarClass,
  getStatusStok,
  getClassKategori,
  getFilteredSortedBarang,
  formatRupiah,
  getExpiredInfo,
} from "./state.js";
import { renderPagination } from "./ui.js";

// Mengisi ulang <select> secara dinamis sambil mempertahankan nilai terpilih
function populateSelectOptions(selectEl, items, includeEmptyLabel = null) {
  if (!selectEl) return;
  const prevValue = selectEl.value;
  selectEl.innerHTML = "";

  if (includeEmptyLabel !== null) {
    const emptyOpt = document.createElement("option");
    emptyOpt.value = "";
    emptyOpt.textContent = includeEmptyLabel;
    selectEl.appendChild(emptyOpt);
  }

  items.forEach((label) => {
    const opt = document.createElement("option");
    opt.value = label;
    opt.textContent = label;
    selectEl.appendChild(opt);
  });

  if (prevValue && items.includes(prevValue)) {
    selectEl.value = prevValue;
  } else if (includeEmptyLabel !== null) {
    selectEl.value = "";
  } else if (items.length > 0) {
    selectEl.value = items[0];
  }
}

// Merender daftar opsi Kategori & Satuan Kustom di semua form, filter, dan Pengaturan
export function renderOpsiKustom({ onRemoveKategori, onRemoveSatuan } = {}) {
  const kategoriList =
    Array.isArray(state.pengaturan.kategoriList) && state.pengaturan.kategoriList.length > 0
      ? state.pengaturan.kategoriList
      : ["Bahan Baku", "Produk Jadi", "Kemasan"];
  const satuanList =
    Array.isArray(state.pengaturan.satuanList) && state.pengaturan.satuanList.length > 0
      ? state.pengaturan.satuanList
      : ["Pcs", "Kg", "Dus"];

  // Select Kategori (Form Tambah, Modal Edit, Filter Inventaris)
  populateSelectOptions(document.getElementById("kategori"), kategoriList);
  populateSelectOptions(document.getElementById("edit-kategori"), kategoriList);
  populateSelectOptions(document.getElementById("filter-kategori"), kategoriList, "Semua Kategori");

  // Select Satuan (Modal Edit, Filter Inventaris)
  populateSelectOptions(document.getElementById("edit-satuan"), satuanList);
  populateSelectOptions(document.getElementById("filter-satuan"), satuanList, "Semua Satuan");

  // Pill Radio Satuan di Dashboard
  const radioGroup = document.getElementById("satuan-radio-group");
  if (radioGroup) {
    const checkedBefore = radioGroup.querySelector('input[name="satuan"]:checked')?.value;
    radioGroup.innerHTML = "";
    satuanList.forEach((sat, idx) => {
      const label = document.createElement("label");
      label.className = "pill-radio";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "satuan";
      input.value = sat;
      if (checkedBefore ? checkedBefore === sat : idx === 0) {
        input.checked = true;
      }
      const span = document.createElement("span");
      span.textContent = sat;
      label.append(input, span);
      radioGroup.appendChild(label);
    });
    if (!radioGroup.querySelector('input[name="satuan"]:checked')) {
      const first = radioGroup.querySelector('input[name="satuan"]');
      if (first) first.checked = true;
    }
  }

  // Pill List Kategori di Halaman Pengaturan
  const katPillWrap = document.getElementById("custom-kategori-list");
  if (katPillWrap) {
    katPillWrap.innerHTML = "";
    kategoriList.forEach((kat) => {
      const pill = document.createElement("span");
      pill.className = "custom-pill";
      pill.appendChild(document.createTextNode(kat));

      const btnRemove = document.createElement("button");
      btnRemove.type = "button";
      btnRemove.className = "custom-pill-remove";
      btnRemove.textContent = "×";
      btnRemove.title = `Hapus kategori ${kat}`;
      btnRemove.setAttribute("aria-label", `Hapus kategori ${kat}`);
      btnRemove.disabled = Boolean(state.isOffline);
      if (typeof onRemoveKategori === "function") {
        btnRemove.addEventListener("click", () => onRemoveKategori(kat));
      }
      pill.appendChild(btnRemove);
      katPillWrap.appendChild(pill);
    });
  }

  // Pill List Satuan di Halaman Pengaturan
  const satPillWrap = document.getElementById("custom-satuan-list");
  if (satPillWrap) {
    satPillWrap.innerHTML = "";
    satuanList.forEach((sat) => {
      const pill = document.createElement("span");
      pill.className = "custom-pill";
      pill.appendChild(document.createTextNode(sat));

      const btnRemove = document.createElement("button");
      btnRemove.type = "button";
      btnRemove.className = "custom-pill-remove";
      btnRemove.textContent = "×";
      btnRemove.title = `Hapus satuan ${sat}`;
      btnRemove.setAttribute("aria-label", `Hapus satuan ${sat}`);
      btnRemove.disabled = Boolean(state.isOffline);
      if (typeof onRemoveSatuan === "function") {
        btnRemove.addEventListener("click", () => onRemoveSatuan(sat));
      }
      pill.appendChild(btnRemove);
      satPillWrap.appendChild(pill);
    });
  }
}

// Sinkronisasi nama profil, usaha, avatar inisial, opsi kustom, dan legenda ambang batas
export function renderProfilDanLegenda(callbacks = {}) {
  const { namaPengguna, namaUsaha, batasMenipis, batasAman } = state.pengaturan;
  const inisial = getInisial(namaPengguna);
  const avatarClass = getAvatarClass(state.akunAktif?.username);

  document.getElementById("sidebar-nama").textContent = namaPengguna;
  document.getElementById("sidebar-usaha").textContent = namaUsaha;
  document.getElementById("topbar-name").textContent = namaPengguna;
  document.getElementById("set-preview-nama").textContent = namaPengguna;
  document.getElementById("set-preview-usaha").textContent = namaUsaha;

  ["sidebar-avatar", "topbar-avatar", "set-avatar"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = inisial;
    el.classList.remove("avatar-indigo", "avatar-emerald", "avatar-dark", "avatar-forest");
    el.classList.add(avatarClass);
  });

  // Form Pengaturan
  document.getElementById("set-nama-pengguna").value = namaPengguna;
  document.getElementById("set-nama-usaha").value = namaUsaha;
  document.getElementById("set-batas-menipis").value = batasMenipis;
  document.getElementById("range-batas-menipis").value = Math.min(30, batasMenipis);
  document.getElementById("set-batas-aman").value = batasAman;
  document.getElementById("range-batas-aman").value = Math.min(50, batasAman);

  const maksMenipis = batasMenipis - 1;
  const maksSedang = batasAman - 1;

  document.getElementById("legenda-aman").innerHTML = `<span class="dot dot-forest"></span>Aman (&ge; ${batasAman})`;
  document.getElementById("legenda-sedang").innerHTML = `<span class="dot dot-ochre"></span>Sedang (${batasMenipis}&ndash;${maksSedang})`;
  document.getElementById("legenda-menipis").innerHTML = `<span class="dot dot-terracotta"></span>Menipis (&le; ${maksMenipis})`;

  renderPengaturanPreview(batasMenipis, batasAman);
  renderOpsiKustom(callbacks);
}

export function renderPengaturanPreview(menipis, aman) {
  const maksMenipis = Math.max(0, menipis - 1);
  const maksSedang = Math.max(menipis, aman - 1);
  document.getElementById("val-menipis").textContent = menipis;
  document.getElementById("val-aman").textContent = aman;
  document.getElementById("prev-menipis").innerHTML = `<span class="dot dot-terracotta"></span>Menipis: &le; ${maksMenipis}`;
  document.getElementById("prev-sedang").innerHTML = `<span class="dot dot-ochre"></span>Sedang: ${menipis}&ndash;${maksSedang}`;
  document.getElementById("prev-aman").innerHTML = `<span class="dot dot-forest"></span>Aman: &ge; ${aman}`;
}

// 02 — RENDER DASHBOARD
export function renderDashboard({ onQuickRestock }) {
  const totalSku = state.semuaBarang.length;
  const totalUnit = state.semuaBarang.reduce((acc, item) => acc + Number(item.stok), 0);
  const aman = state.semuaBarang.filter((item) => getStatusStok(item.stok).key === "aman").length;
  const sedang = state.semuaBarang.filter((item) => getStatusStok(item.stok).key === "sedang").length;
  const kritisList = state.semuaBarang
    .filter((item) => getStatusStok(item.stok).key === "menipis")
    .sort((a, b) => a.stok - b.stok);

  const pctNum = (n) => (totalSku > 0 ? Math.round((n / totalSku) * 100) : 0);
  const pctAman = pctNum(aman);
  const pctSedang = pctNum(sedang);
  const pctKritis = pctNum(kritisList.length);
  const pctSkuAktif = totalSku > 0 ? Math.min(100, Math.round((totalUnit / (totalSku * state.pengaturan.batasAman)) * 100)) : 0;

  // Update 4 Dynamic Arc Gauge SVG pada KPI Dashboard (panjang path = 56)
  const setKpiArc = (id, persen) => {
    const el = document.getElementById(id);
    if (!el) return;
    const maxLen = 56;
    const clamped = Math.max(0, Math.min(100, persen));
    const offset = clamped > 0 ? maxLen - (maxLen * Math.max(6, clamped)) / 100 : maxLen;
    el.setAttribute("stroke-dashoffset", offset.toFixed(1));
  };

  setKpiArc("kpi-arc-total", pctSkuAktif);
  setKpiArc("kpi-arc-aman", pctAman);
  setKpiArc("kpi-arc-sedang", pctSedang);
  setKpiArc("kpi-arc-menipis", pctKritis);

  document.getElementById("kpi-total").textContent = totalSku;
  document.getElementById("kpi-total-sub").textContent = `${totalUnit} total unit`;
  document.getElementById("kpi-aman").textContent = aman;
  document.getElementById("kpi-aman-pct").textContent = `${pctAman}%`;
  document.getElementById("kpi-sedang").textContent = sedang;
  document.getElementById("kpi-sedang-pct").textContent = `${pctSedang}%`;
  document.getElementById("kpi-menipis").textContent = kritisList.length;
  document.getElementById("kpi-menipis-pct").textContent = `${pctKritis}%`;

  // Badge jumlah kritis di Sidebar Rail
  const navBadge = document.getElementById("nav-badge-menipis");
  navBadge.textContent = kritisList.length;
  navBadge.classList.toggle("hidden", kritisList.length === 0);

  // Kanan 1: Perlu Restock Segera (pill rows)
  const restockContainer = document.getElementById("dash-restock-list");
  restockContainer.innerHTML = "";
  if (kritisList.length === 0) {
    restockContainer.innerHTML = '<p class="empty-note">Semua stok dalam kondisi aman.</p>';
  } else {
    kritisList.slice(0, 4).forEach((item) => {
      const row = document.createElement("div");
      row.className = "pill-row-item";

      const info = document.createElement("div");
      info.className = "pill-row-info";
      const title = document.createElement("strong");
      title.textContent = item.nama;
      const sub = document.createElement("span");
      sub.textContent = `${item.kategori} • Sisa ${item.stok} ${item.satuan}`;
      info.append(title, sub);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-restock-pill";
      btn.textContent = "+ Restock";
      btn.disabled = Boolean(state.isOffline);
      btn.addEventListener("click", () => onQuickRestock(item));

      row.append(info, btn);
      restockContainer.appendChild(row);
    });
  }

  // Kanan 2: Aktivitas Terakhir (mini editorial timeline)
  const riwayatContainer = document.getElementById("dash-riwayat-list");
  riwayatContainer.innerHTML = "";
  if (state.daftarRiwayat.length === 0) {
    riwayatContainer.innerHTML = '<p class="empty-note">Belum ada aktivitas stok tercatat.</p>';
  } else {
    state.daftarRiwayat.slice(0, 4).forEach((log) => {
      const row = document.createElement("div");
      row.className = "mini-log-item";

      const info = document.createElement("div");
      info.className = "mini-log-info";
      const title = document.createElement("strong");
      title.textContent = log.nama;
      const sub = document.createElement("span");
      sub.textContent = `${log.waktu} • ${log.keterangan}`;
      info.append(title, sub);

      const badge = document.createElement("span");
      badge.className = `status-badge ${getRiwayatStatusClass(log.jenis)}`;
      badge.textContent = log.perubahan || log.jenis;

      row.append(info, badge);
      riwayatContainer.appendChild(row);
    });
  }
}

// 03 — RENDER INVENTARIS (OPEN TABLE + PILL BUTTONS + PAGINATION)
export function renderInventaris({ onStepStok, onEdit, onDelete }) {
  const tbody = document.getElementById("tabel-inventaris");
  const infoJumlah = document.getElementById("info-jumlah");
  const pagContainer = document.getElementById("pagination-inventaris");

  const filtered = getFilteredSortedBarang();
  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));

  if (state.pageInventaris > totalPages) {
    state.pageInventaris = totalPages;
  }

  const startIdx = (state.pageInventaris - 1) * ITEMS_PER_PAGE;
  const pageItems = filtered.slice(startIdx, startIdx + ITEMS_PER_PAGE);

  tbody.innerHTML = "";

  if (pageItems.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="7" class="empty-row">Tidak ada barang yang sesuai dengan filter atau pencarian.</td></tr>';
    infoJumlah.textContent = `Menampilkan 0 dari ${state.semuaBarang.length} barang`;
    pagContainer.innerHTML = "";
    return;
  }

  pageItems.forEach((barang) => {
    const tr = document.createElement("tr");
    const statusInfo = getStatusStok(barang.stok);
    if (statusInfo.isMenipis) {
      tr.classList.add("stok-menipis");
    }

    const tdNama = document.createElement("td");
    tdNama.textContent = barang.nama;
    if (barang.prioritas) {
      const badge = document.createElement("span");
      badge.className = "badge-prioritas";
      badge.textContent = "Prioritas";
      tdNama.appendChild(badge);
    }

    const expInfo = getExpiredInfo(barang.expiredDate);
    if (expInfo && (expInfo.status === "expired" || expInfo.status === "soon")) {
      const expBadge = document.createElement("span");
      expBadge.className = expInfo.badgeClass;
      expBadge.textContent = expInfo.label;
      expBadge.title = `Kedaluwarsa: ${expInfo.formatted}`;
      tdNama.appendChild(expBadge);
    }

    const supplierText = String(barang.supplier || "").trim();
    if (supplierText || (expInfo && expInfo.status === "ok")) {
      const metaParts = [];
      if (supplierText) metaParts.push(`Supplier: ${supplierText}`);
      if (expInfo && expInfo.status === "ok") metaParts.push(`Exp: ${expInfo.formatted}`);
      const subMeta = document.createElement("span");
      subMeta.className = "item-sub-meta";
      subMeta.textContent = metaParts.join(" • ");
      tdNama.appendChild(subMeta);
    }

    const tdKat = document.createElement("td");
    const badgeKat = document.createElement("span");
    badgeKat.className = getClassKategori(barang.kategori);
    badgeKat.textContent = barang.kategori;
    tdKat.appendChild(badgeKat);

    const tdSat = document.createElement("td");
    tdSat.textContent = barang.satuan;

    const tdHarga = document.createElement("td");
    tdHarga.className = "tabular";
    const hargaVal = Number(barang.harga) || 0;
    tdHarga.textContent = hargaVal > 0 ? formatRupiah(hargaVal) : "—";

    const tdStok = document.createElement("td");
    tdStok.className = "tabular";
    tdStok.textContent = barang.stok;

    const tdStatus = document.createElement("td");
    const badgeStatus = document.createElement("span");
    badgeStatus.className = `status-badge ${statusInfo.className}`;
    const dot = document.createElement("span");
    dot.className = "dot";
    badgeStatus.append(dot, document.createTextNode(statusInfo.label));
    tdStatus.appendChild(badgeStatus);

    // Aksi: Lingkaran (- / +) & Pill (Edit / Stok, Hapus)
    const tdAksi = document.createElement("td");
    const group = document.createElement("div");
    group.className = "aksi-group";

    const btnMinus = document.createElement("button");
    btnMinus.type = "button";
    btnMinus.className = "btn-step";
    btnMinus.textContent = "-";
    btnMinus.title = "Kurangi 1 stok";
    btnMinus.disabled = Boolean(state.isOffline);
    btnMinus.addEventListener("click", () => onStepStok(barang, -1));

    const btnPlus = document.createElement("button");
    btnPlus.type = "button";
    btnPlus.className = "btn-step";
    btnPlus.textContent = "+";
    btnPlus.title = "Tambah 1 stok";
    btnPlus.disabled = Boolean(state.isOffline);
    btnPlus.addEventListener("click", () => onStepStok(barang, 1));

    const btnEdit = document.createElement("button");
    btnEdit.type = "button";
    btnEdit.className = "btn-pill-sm";
    btnEdit.textContent = "Edit / Stok";
    btnEdit.disabled = Boolean(state.isOffline);
    btnEdit.addEventListener("click", () => onEdit(barang));

    const btnHapus = document.createElement("button");
    btnHapus.type = "button";
    btnHapus.className = "btn-pill-sm btn-pill-danger";
    btnHapus.textContent = "Hapus";
    btnHapus.disabled = Boolean(state.isOffline);
    btnHapus.addEventListener("click", () => onDelete(barang));

    group.append(btnMinus, btnPlus, btnEdit, btnHapus);
    tdAksi.appendChild(group);

    tr.append(tdNama, tdKat, tdSat, tdHarga, tdStok, tdStatus, tdAksi);
    tbody.appendChild(tr);
  });

  const endNum = startIdx + pageItems.length;
  infoJumlah.textContent = `Menampilkan ${startIdx + 1}–${endNum} dari ${totalItems} barang`;

  renderPagination(pagContainer, state.pageInventaris, totalPages, (newPage) => {
    state.pageInventaris = newPage;
    renderInventaris({ onStepStok, onEdit, onDelete });
  });
}

// 04 — RENDER LAPORAN (RADIAL ARC + BARS + SOFT SAND PANEL)
export function renderLaporan({ onQuickRestock }) {
  const totalSku = state.semuaBarang.length;
  const totalUnit = state.semuaBarang.reduce((acc, item) => acc + Number(item.stok), 0);
  const aman = state.semuaBarang.filter((item) => getStatusStok(item.stok).key === "aman").length;
  const sedang = state.semuaBarang.filter((item) => getStatusStok(item.stok).key === "sedang").length;
  const kritis = state.semuaBarang
    .filter((item) => getStatusStok(item.stok).key === "menipis")
    .sort((a, b) => a.stok - b.stok);
  const prioritas = state.semuaBarang.filter((item) => item.prioritas).length;

  const pct = (n) => (totalSku > 0 ? `${Math.round((n / totalSku) * 100)}%` : "0%");

  document.getElementById("lap-total-sku").textContent = totalSku;
  document.getElementById("lap-total-unit").textContent = totalUnit;
  document.getElementById("lap-pct-aman").textContent = pct(aman);
  document.getElementById("lap-pct-sedang").textContent = pct(sedang);
  document.getElementById("lap-pct-menipis").textContent = pct(kritis.length);
  document.getElementById("lap-prioritas").textContent = prioritas;

  // Hitung Total Nilai Aset Gudang & Estimasi Biaya Restock (untuk barang < batasAman)
  const { batasAman } = state.pengaturan;
  const totalNilaiAset = state.semuaBarang.reduce(
    (acc, item) => acc + Number(item.stok) * (Number(item.harga) || 0),
    0
  );
  const barangKurangAman = state.semuaBarang.filter((item) => item.stok < batasAman);
  const estimasiRestock = barangKurangAman.reduce(
    (acc, item) => acc + (batasAman - Number(item.stok)) * (Number(item.harga) || 0),
    0
  );

  document.getElementById("lap-total-aset").textContent = formatRupiah(totalNilaiAset);
  document.getElementById("lap-estimasi-restock").textContent = formatRupiah(estimasiRestock);
  document.getElementById("lap-restock-note").textContent =
    `Estimasi menambah ${barangKurangAman.length} SKU agar mencapai batas aman (${batasAman})`;

  // Perbarui header khusus cetak PDF (@media print)
  const printUsaha = document.getElementById("print-usaha");
  const printOperator = document.getElementById("print-operator");
  const printTanggal = document.getElementById("print-tanggal");
  if (printUsaha) printUsaha.textContent = state.pengaturan.namaUsaha;
  if (printOperator) printOperator.textContent = state.pengaturan.namaPengguna;
  if (printTanggal) {
    printTanggal.textContent = new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date());
  }

  // Progress Bar & Radial Arc SVG per Kategori (dinamis mengikuti daftar kustom)
  const barsContainer = document.getElementById("lap-kategori-bars");
  barsContainer.innerHTML = "";

  const baseKategori = Array.isArray(state.pengaturan.kategoriList)
    ? state.pengaturan.kategoriList
    : ["Bahan Baku", "Produk Jadi", "Kemasan"];
  const allKategoriNames = [...baseKategori];
  state.semuaBarang.forEach((b) => {
    if (b.kategori && !allKategoriNames.some((k) => k.toLowerCase() === b.kategori.toLowerCase())) {
      allKategoriNames.push(b.kategori);
    }
  });

  const fillPalette = ["fill-forest", "fill-terracotta", "fill-ochre"];
  const arcSlots = [
    { arcId: "arc-bahan-baku", maxLen: 308 },
    { arcId: "arc-produk-jadi", maxLen: 226 },
    { arcId: "arc-kemasan", maxLen: 145 },
  ];

  // Reset semua arc sebelum mengisi 3 kategori teratas
  arcSlots.forEach(({ arcId, maxLen }) => {
    const arcEl = document.getElementById(arcId);
    if (arcEl) arcEl.setAttribute("stroke-dashoffset", String(maxLen));
  });

  allKategoriNames.forEach((nama, idx) => {
    const items = state.semuaBarang.filter(
      (b) => String(b.kategori || "").toLowerCase() === nama.toLowerCase()
    );
    const units = items.reduce((acc, b) => acc + Number(b.stok), 0);
    const persen = totalUnit > 0 ? Math.round((units / totalUnit) * 100) : 0;

    if (idx < arcSlots.length) {
      const { arcId, maxLen } = arcSlots[idx];
      const arcEl = document.getElementById(arcId);
      if (arcEl) {
        const offset = maxLen - (maxLen * Math.max(4, persen)) / 100;
        arcEl.setAttribute("stroke-dashoffset", String(totalUnit > 0 ? offset : maxLen));
      }
    }

    const wrap = document.createElement("div");
    wrap.className = "cat-bar-item";

    const top = document.createElement("div");
    top.className = "cat-bar-top";
    const left = document.createElement("strong");
    left.textContent = nama;
    const right = document.createElement("span");
    right.className = "tabular text-muted";
    right.textContent = `${persen}% • ${items.length} jenis • ${units} unit`;
    top.append(left, right);

    const track = document.createElement("div");
    track.className = "cat-bar-track";
    const fill = document.createElement("div");
    fill.className = `cat-bar-fill ${fillPalette[idx % fillPalette.length]}`;
    fill.style.width = `${persen}%`;
    track.appendChild(fill);

    wrap.append(top, track);
    barsContainer.appendChild(wrap);
  });

  // Panel Kanan: Perlu Segera Restock (Pill Rows)
  const listEl = document.getElementById("lap-restock-list");
  listEl.innerHTML = "";
  if (kritis.length === 0) {
    listEl.innerHTML = '<p class="empty-note">Tidak ada barang yang perlu restock saat ini.</p>';
    return;
  }

  kritis.forEach((item) => {
    const row = document.createElement("div");
    row.className = "pill-row-item";

    const info = document.createElement("div");
    info.className = "pill-row-info";
    const title = document.createElement("strong");
    title.textContent = item.nama;
    const sub = document.createElement("span");
    sub.textContent = `${item.kategori} • Sisa ${item.stok} ${item.satuan}`;
    info.append(title, sub);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-restock-pill";
    btn.textContent = "+ Restock";
    btn.disabled = Boolean(state.isOffline);
    btn.addEventListener("click", () => onQuickRestock(item));

    row.append(info, btn);
    listEl.appendChild(row);
  });
}

// 05 — RENDER RIWAYAT (EDITORIAL VERTICAL TIMELINE)
function getRiwayatStatusClass(jenis) {
  if (jenis === "Masuk") return "status-aman";
  if (jenis === "Keluar") return "status-sedang";
  if (jenis === "Edit") return "status-edit";
  return "status-menipis";
}

function getTimelineNodeClass(jenis) {
  if (jenis === "Masuk") return "node-masuk";
  if (jenis === "Keluar") return "node-keluar";
  if (jenis === "Edit") return "node-edit";
  return "node-hapus";
}

export function renderRiwayat() {
  const container = document.getElementById("timeline-riwayat");
  const infoEl = document.getElementById("info-riwayat");
  const pagContainer = document.getElementById("pagination-riwayat");

  const filtered = state.filterRiwayat
    ? state.daftarRiwayat.filter((r) => r.jenis === state.filterRiwayat)
    : state.daftarRiwayat;

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));
  if (state.pageRiwayat > totalPages) state.pageRiwayat = totalPages;

  const startIdx = (state.pageRiwayat - 1) * ITEMS_PER_PAGE;
  const pageItems = filtered.slice(startIdx, startIdx + ITEMS_PER_PAGE);

  container.innerHTML = "";
  if (pageItems.length === 0) {
    container.innerHTML = '<p class="empty-note">Belum ada aktivitas stok tercatat.</p>';
    infoEl.textContent = "Menampilkan 0 aktivitas";
    pagContainer.innerHTML = "";
    return;
  }

  pageItems.forEach((item) => {
    const row = document.createElement("div");
    row.className = "timeline-row";

    const time = document.createElement("div");
    time.className = "timeline-time tabular";
    time.textContent = item.waktu;

    const axis = document.createElement("div");
    axis.className = "timeline-axis";
    const node = document.createElement("span");
    node.className = `timeline-node ${getTimelineNodeClass(item.jenis)}`;
    axis.appendChild(node);

    const content = document.createElement("div");
    content.className = "timeline-content";

    const top = document.createElement("div");
    top.className = "timeline-top";
    const badge = document.createElement("span");
    badge.className = `status-badge ${getRiwayatStatusClass(item.jenis)}`;
    const dot = document.createElement("span");
    dot.className = "dot";
    badge.append(dot, document.createTextNode(item.jenis));
    top.appendChild(badge);

    const title = document.createElement("div");
    title.className = "timeline-title";
    title.textContent = item.nama;

    const detail = document.createElement("div");
    detail.className = "timeline-detail tabular";
    const hargaSnap = Number(item.hargaSaatTransaksi) || 0;
    const hargaTeks = hargaSnap > 0 ? `  •  Harga: ${formatRupiah(hargaSnap)}` : "";
    detail.textContent = `${item.perubahan}  →  Stok akhir: ${item.stokAkhir}${hargaTeks}`;

    const meta = document.createElement("div");
    meta.className = "timeline-meta";
    meta.textContent = `${item.operator || state.pengaturan.namaPengguna} • ${item.keterangan}`;

    content.append(top, title, detail, meta);
    row.append(time, axis, content);
    container.appendChild(row);
  });

  const endNum = startIdx + pageItems.length;
  infoEl.textContent = `Menampilkan ${startIdx + 1}–${endNum} dari ${totalItems} aktivitas`;

  renderPagination(pagContainer, state.pageRiwayat, totalPages, (newPage) => {
    state.pageRiwayat = newPage;
    renderRiwayat();
  });
}
