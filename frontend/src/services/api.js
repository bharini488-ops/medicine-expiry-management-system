import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api";

const STORAGE_KEYS = {
  ACCESS: "medvault_access_token",
  REFRESH: "medvault_refresh_token",
  REMEMBER: "medvault_remember_me",
  OWNER: "medvault_owner_profile",
};

export function getTokenStorage() {
  const remember = localStorage.getItem(STORAGE_KEYS.REMEMBER) === "true";
  return remember ? localStorage : sessionStorage;
}

export function getStoredTokens() {
  const access =
    localStorage.getItem(STORAGE_KEYS.ACCESS) || sessionStorage.getItem(STORAGE_KEYS.ACCESS);
  const refresh =
    localStorage.getItem(STORAGE_KEYS.REFRESH) || sessionStorage.getItem(STORAGE_KEYS.REFRESH);
  return { access, refresh };
}

export function saveAuthSession({ access, refresh, remember_me, owner }) {
  clearAuthSession();
  localStorage.setItem(STORAGE_KEYS.REMEMBER, remember_me ? "true" : "false");
  const store = remember_me ? localStorage : sessionStorage;
  if (access) store.setItem(STORAGE_KEYS.ACCESS, access);
  if (refresh) store.setItem(STORAGE_KEYS.REFRESH, refresh);
  if (owner) store.setItem(STORAGE_KEYS.OWNER, JSON.stringify(owner));
}

export function updateStoredOwner(owner) {
  const store = getTokenStorage();
  store.setItem(STORAGE_KEYS.OWNER, JSON.stringify(owner));
}

export function getStoredOwner() {
  const raw =
    localStorage.getItem(STORAGE_KEYS.OWNER) || sessionStorage.getItem(STORAGE_KEYS.OWNER);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearAuthSession() {
  [localStorage, sessionStorage].forEach((store) => {
    store.removeItem(STORAGE_KEYS.ACCESS);
    store.removeItem(STORAGE_KEYS.REFRESH);
    store.removeItem(STORAGE_KEYS.OWNER);
  });
  localStorage.removeItem(STORAGE_KEYS.REMEMBER);
}

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const { access } = getStoredTokens();
  if (access) {
    config.headers.Authorization = `Bearer ${access}`;
  }
  return config;
});

let refreshPromise = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const isAuthEndpoint =
      originalRequest?.url?.includes("/auth/login/") ||
      originalRequest?.url?.includes("/auth/refresh/") ||
      originalRequest?.url?.includes("/auth/forgot-password/") ||
      originalRequest?.url?.includes("/auth/reset-password/");

    if (error.response?.status === 401 && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;
      const { refresh } = getStoredTokens();
      if (!refresh) {
        clearAuthSession();
        window.dispatchEvent(new Event("medvault:session-expired"));
        return Promise.reject(error);
      }

      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(`${API_BASE_URL}/auth/refresh/`, { refresh })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const res = await refreshPromise;
        const store = getTokenStorage();
        store.setItem(STORAGE_KEYS.ACCESS, res.data.access);
        if (res.data.refresh) {
          store.setItem(STORAGE_KEYS.REFRESH, res.data.refresh);
        }
        originalRequest.headers.Authorization = `Bearer ${res.data.access}`;
        return api(originalRequest);
      } catch (refreshError) {
        clearAuthSession();
        window.dispatchEvent(new Event("medvault:session-expired"));
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  }
);

export function extractErrorMessage(err, fallback = "An unexpected error occurred.") {
  const data = err?.response?.data;
  if (!data) return err?.message || fallback;
  if (typeof data === "string") return data;
  if (data.detail) return String(data.detail);
  if (data.error && typeof data.error === "string" && !data.details) return data.error;
  if (data.non_field_errors?.length) return data.non_field_errors[0];
  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    if (Array.isArray(val) && val.length > 0) return `${firstKey}: ${val[0]}`;
    if (typeof val === "string") return val;
    if (typeof val === "object" && val !== null) {
      const subKey = Object.keys(val)[0];
      if (subKey) {
        const subVal = val[subKey];
        return Array.isArray(subVal) ? `${subKey}: ${subVal[0]}` : String(subVal);
      }
    }
  }
  return fallback;
}

export default api;
