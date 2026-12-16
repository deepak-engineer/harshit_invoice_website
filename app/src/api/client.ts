import { CronsApiClient } from '@crons/shared';
import { APP_CONFIG } from '../config/env';
import {
  clearTokens,
  getAccessToken,
  getOrCreateDeviceId,
  getRefreshToken,
  saveTokens,
} from '../storage/secureTokens';

type AuthInvalidatedListener = () => void;

let authInvalidatedListener: AuthInvalidatedListener | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAuthInvalidatedListener(listener: AuthInvalidatedListener | null): void {
  authInvalidatedListener = listener;
}

async function performTokenRefresh(): Promise<string | null> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) {
    await clearTokens();
    authInvalidatedListener?.();
    return null;
  }

  try {
    const deviceId = await getOrCreateDeviceId();
    const bareClient = new CronsApiClient({
      baseUrl: APP_CONFIG.apiBaseUrl,
    });
    const tokens = await bareClient.refreshAuthTokens({
      refresh_token: refreshToken,
      device_id: deviceId,
      app_version: APP_CONFIG.appVersion,
    });
    await saveTokens(tokens.access_token, tokens.refresh_token);
    return tokens.access_token;
  } catch {
    await clearTokens();
    authInvalidatedListener?.();
    return null;
  }
}

export async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = performTokenRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export const apiClient = new CronsApiClient({
  baseUrl: APP_CONFIG.apiBaseUrl,
  getAccessToken,
  onRefreshTokens: refreshAccessTokenSingleFlight,
});
