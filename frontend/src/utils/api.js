import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/invoice_backend/api';
const API_V1_BASE_URL = import.meta.env.VITE_API_V1_URL || `${API_BASE_URL}/v1`;

let cachedCsrfToken = '';
let pendingCsrfRequest = null;

export const readCookie = (name) => {
  if (typeof document === 'undefined' || !document.cookie) {
    return '';
  }
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
};

export const setCsrfToken = (token) => {
  if (typeof token === 'string' && token.length > 0) {
    cachedCsrfToken = token;
  }
};

export const ensureCsrfToken = async () => {
  const cookieToken = readCookie('XSRF-TOKEN');
  if (cookieToken) {
    cachedCsrfToken = cookieToken;
    return cookieToken;
  }
  if (cachedCsrfToken) {
    return cachedCsrfToken;
  }

  if (!pendingCsrfRequest) {
    pendingCsrfRequest = axios
      .get(`${API_V1_BASE_URL}/auth/csrf-token`, { withCredentials: true })
      .then((res) => {
        const token = res?.data?.csrf_token || readCookie('XSRF-TOKEN') || '';
        if (token) {
          cachedCsrfToken = token;
        }
        return token;
      })
      .finally(() => {
        pendingCsrfRequest = null;
      });
  }

  return pendingCsrfRequest;
};

const attachInterceptors = (instance) => {
  instance.interceptors.request.use(async (config) => {
    const method = (config.method || 'get').toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const token = await ensureCsrfToken();
      if (token) {
        config.headers = config.headers || {};
        config.headers['X-CSRF-Token'] = token;
      }
    }
    return config;
  });

  instance.interceptors.response.use(
    (response) => {
      if (response?.data?.csrf_token) {
        setCsrfToken(response.data.csrf_token);
      }
      return response;
    },
    (error) => {
      if (error.response) {
        const code = error.response.data?.error?.code || error.response.data?.code;
        if (error.response.status === 401 && window.location.pathname !== '/login') {
          window.location.href = '/login';
        } else if (
          error.response.status === 403 &&
          code === 'PASSWORD_CHANGE_REQUIRED' &&
          window.location.pathname !== '/login'
        ) {
          window.location.href = '/login?forcePasswordChange=1';
        }
      }
      return Promise.reject(error);
    }
  );
  return instance;
};

const api = attachInterceptors(
  axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    headers: { 'Content-Type': 'application/json' },
  })
);

export const v1Api = attachInterceptors(
  axios.create({
    baseURL: API_V1_BASE_URL,
    withCredentials: true,
    headers: { 'Content-Type': 'application/json' },
  })
);

export default api;
