import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

/** Origin only (no /api path) - used for socket.io and similar. */
export const API_ORIGIN = (() => {
  try {
    return new URL(API_BASE_URL, window.location.origin).origin;
  } catch {
    return 'http://localhost:5000';
  }
})();

const AUTH_PATHS = ['/auth/login', '/auth/signup', '/auth/refresh-token', '/auth/logout', '/auth/forgot-password', '/auth/reset-password'];

const API = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000, // generous: free-tier hosts cold start
  withCredentials: true, // refresh token lives in an httpOnly cookie
});

export const getToken = () => {
  try {
    return localStorage.getItem('accessToken') || localStorage.getItem('token');
  } catch {
    return null;
  }
};

export const clearSession = () => {
  try {
    ['accessToken', 'token', 'user'].forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
};

const PUBLIC_PATHS = ['/', '/login', '/signup', '/about', '/contact', '/forgot-password'];
const redirectToLogin = () => {
  const p = window.location.pathname;
  if (PUBLIC_PATHS.includes(p) || p.startsWith('/reset-password') || p.endsWith('/signup')) return;
  window.location.assign('/login');
};

API.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Single-flight token refresh so parallel 401s trigger one refresh call.
let refreshPromise = null;
const refreshAccessToken = () => {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${API_BASE_URL}/auth/refresh-token`, null, { withCredentials: true, timeout: 15000 })
      .then((res) => {
        const token = res.data?.data?.accessToken || res.data?.accessToken;
        if (!token) throw new Error('No access token in refresh response');
        localStorage.setItem('accessToken', token);
        return token;
      })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
};

const isIdempotent = (config) => ['get', 'head', 'options'].includes((config?.method || 'get').toLowerCase());

const normalizeMessage = (error) => {
  const data = error.response?.data;
  if (data && typeof data.message === 'string' && data.message) return data.message;
  if (error.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
  if (!error.response) return 'Network error. Please check your connection and try again.';
  if (error.response.status >= 500) return 'Something went wrong on our side. Please try again shortly.';
  return error.message || 'Request failed';
};

API.interceptors.response.use(
  (res) => res,
  async (error) => {
    const config = error.config;
    if (!config) return Promise.reject(error);

    // Retry idempotent GETs once on network-level failure (no response received).
    if (!error.response && isIdempotent(config) && !config.__retried && error.code !== 'ERR_CANCELED') {
      config.__retried = true;
      await new Promise((r) => setTimeout(r, 600));
      return API(config);
    }

    const status = error.response?.status;
    const url = config.url || '';
    const isAuthCall = AUTH_PATHS.some((p) => url.includes(p));

    if (status === 401 && !isAuthCall && getToken()) {
      if (!config.__authRetried) {
        config.__authRetried = true;
        try {
          const token = await refreshAccessToken();
          config.headers.Authorization = `Bearer ${token}`;
          return API(config);
        } catch {
          /* fall through to logout */
        }
      }
      clearSession();
      redirectToLogin();
    }

    error.userMessage = normalizeMessage(error);
    // Validation errors: {success:false, message, errors:[{field,message}]} -> error.fieldErrors = {field: message}
    const list = error.response?.data?.errors;
    if (Array.isArray(list) && list.length) {
      error.fieldErrors = list.reduce((acc, e) => {
        if (e?.field && !acc[e.field]) acc[e.field] = e.message;
        return acc;
      }, {});
      // Prefer the first specific message when the generic one is just "Validation failed"
      if (/^validation/i.test(error.userMessage) && list[0]?.message) error.userMessage = list[0].message;
    }
    if (!error.response || !error.response.data?.message || error.fieldErrors) error.message = error.userMessage;
    return Promise.reject(error);
  }
);

// ---- Small in-memory GET cache + in-flight dedupe (public catalog data) ----
const cache = new Map(); // key -> { exp, data }
const inflight = new Map(); // key -> promise

/**
 * GET with TTL cache and in-flight de-duplication. Returns response.data.
 * Only use for public, non-user-specific data.
 */
export const cachedGet = (url, { params, ttl = 5 * 60 * 1000 } = {}) => {
  const key = `${url}?${params ? new URLSearchParams(params).toString() : ''}`;
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return Promise.resolve(hit.data);
  if (inflight.has(key)) return inflight.get(key);
  const p = API.get(url, { params })
    .then((res) => {
      cache.set(key, { exp: Date.now() + ttl, data: res.data });
      return res.data;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
};

export const clearApiCache = () => cache.clear();

export default API;
