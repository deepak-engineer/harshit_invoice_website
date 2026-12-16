import axios, { type AxiosInstance } from 'axios';

export function extractApiError(err: unknown, fallback = 'Request failed'): string {
  if (axios.isAxiosError(err)) {
    const data: unknown = err.response?.data;
    if (isRecord(data)) {
      if (isRecord(data.error) && typeof data.error.message === 'string' && data.error.message) {
        return data.error.message;
      }
      if (typeof data.error === 'string' && data.error) {
        return data.error;
      }
      if (typeof data.message === 'string' && data.message) {
        return data.message;
      }
    }
    if (err.message) return err.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

const API_BASE_URL: string = import.meta.env.VITE_API_URL || '/invoice_backend/api';
const API_V1_BASE_URL: string = import.meta.env.VITE_API_V1_URL || '/api/v1';

let cachedCsrfToken = '';
let pendingCsrfRequest: Promise<string> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export const readCookie = (name: string): string => {
  if (typeof document === 'undefined' || !document.cookie) {
    return '';
  }
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  const encoded = match?.[1];
  return encoded ? decodeURIComponent(encoded) : '';
};

export const setCsrfToken = (token: unknown): void => {
  if (typeof token === 'string' && token.length > 0) {
    cachedCsrfToken = token;
  }
};

export const ensureCsrfToken = async (): Promise<string> => {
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
      .get<unknown>(`${API_V1_BASE_URL}/auth/csrf-token`, { withCredentials: true })
      .then((res) => {
        const data = res.data;
        const bodyToken = isRecord(data) && typeof data.csrf_token === 'string' ? data.csrf_token : '';
        const token = bodyToken || readCookie('XSRF-TOKEN') || '';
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

const attachInterceptors = (instance: AxiosInstance): AxiosInstance => {
  instance.interceptors.request.use(async (config) => {
    const method = (config.method || 'get').toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const token = await ensureCsrfToken();
      if (token) {
        config.headers.set('X-CSRF-Token', token);
      }
    }
    return config;
  });

  instance.interceptors.response.use(
    (response) => {
      if (isRecord(response.data) && typeof response.data.csrf_token === 'string') {
        setCsrfToken(response.data.csrf_token);
      }
      return response;
    },
    (error: unknown) => {
      if (axios.isAxiosError(error) && error.response) {
        const rawData: unknown = error.response.data;
        const nestedErr = isRecord(rawData) && isRecord(rawData.error) ? rawData.error : null;
        const code =
          (nestedErr && typeof nestedErr.code === 'string' ? nestedErr.code : undefined) ??
          (isRecord(rawData) && typeof rawData.code === 'string' ? rawData.code : undefined);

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

const api: AxiosInstance = attachInterceptors(
  axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    headers: { 'Content-Type': 'application/json' },
  })
);

export const v1Api: AxiosInstance = attachInterceptors(
  axios.create({
    baseURL: API_V1_BASE_URL,
    withCredentials: true,
    headers: { 'Content-Type': 'application/json' },
  })
);

/**
 * Fetch paginated /api/v1 collections in OpenAPI-compliant <=100-item chunks.
 */
export async function fetchAllPaginated<T>(
  path: string,
  params: Record<string, string | number | boolean | undefined> = {},
  maxPages = 20
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const res = await v1Api.get<{
      data?: T[];
      meta?: { page?: number; total_pages?: number };
    }>(path, {
      params: { ...params, page, per_page: 100 },
    });
    const batch = Array.isArray(res.data?.data) ? res.data.data : [];
    items.push(...batch);
    const totalPages = res.data?.meta?.total_pages ?? 1;
    if (page >= totalPages || batch.length === 0) {
      break;
    }
  }
  return items;
}

export default api;
