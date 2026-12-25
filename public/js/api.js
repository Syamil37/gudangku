// Modul komunikasi REST API ke Backend (otomatis lokal atau Vercel serverless)
const isLocal =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
export const API_BASE = isLocal
  ? "http://localhost:8080/api"
  : `${window.location.origin}/api`;

let authToken = null;

export function setAuthToken(token) {
  authToken = token || null;
}

export function getAuthToken() {
  return authToken;
}

export function clearAuthToken() {
  authToken = null;
}

async function requestJson(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const response = await fetch(url, { ...options, headers });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const err = new Error(data?.pesan || `Permintaan gagal (Status ${response.status})`);
    err.status = response.status;
    throw err;
  }
  return data;
}

export async function pingHealth() {
  const mulai = performance.now();
  const data = await requestJson(`${API_BASE}/health`);
  const latencyMs = Math.max(1, Math.round(performance.now() - mulai));
  return { ...data, latencyMs };
}

export async function fetchAccounts() {
  return requestJson(`${API_BASE}/accounts`);
}

export async function loginApi(payload) {
  return requestJson(`${API_BASE}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function registerApi(payload) {
  return requestJson(`${API_BASE}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function logoutApi() {
  return requestJson(`${API_BASE}/logout`, {
    method: "POST",
  });
}

export async function getMe() {
  return requestJson(`${API_BASE}/me`);
}

export async function changePasswordApi(payload) {
  return requestJson(`${API_BASE}/password`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

// CRUD Inventaris (pemilik ditentukan server dari Authorization Bearer token)
export async function getInventaris() {
  return requestJson(`${API_BASE}/inventaris`);
}

export async function createInventaris(barang) {
  return requestJson(`${API_BASE}/inventaris`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(barang),
  });
}

export async function updateInventaris(id, data) {
  return requestJson(`${API_BASE}/inventaris/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

export async function deleteInventaris(id) {
  return requestJson(`${API_BASE}/inventaris/${id}`, {
    method: "DELETE",
  });
}

export async function importInventarisBulk(items) {
  return requestJson(`${API_BASE}/inventaris/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
}

// Riwayat Aktivitas Stok
export async function getRiwayat() {
  return requestJson(`${API_BASE}/riwayat`);
}

export async function addRiwayat(entri) {
  return requestJson(`${API_BASE}/riwayat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entri),
  });
}

export async function clearRiwayat() {
  return requestJson(`${API_BASE}/riwayat`, {
    method: "DELETE",
  });
}

// Pengaturan per Akun
export async function getPengaturan() {
  return requestJson(`${API_BASE}/pengaturan`);
}

export async function savePengaturan(data) {
  return requestJson(`${API_BASE}/pengaturan`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
