import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { CronsApiError, OtpRequestSchema, OtpVerifySchema } from '@crons/shared';
import { apiClient, refreshAccessTokenSingleFlight, setAuthInvalidatedListener } from '../api/client';
import { APP_CONFIG } from '../config/env';
import { stopShiftTracking } from '../services/locationTracking';
import { clearAllUserLocalData } from '../storage/database';
import {
  clearTokens,
  getAccessToken,
  getOrCreateDeviceId,
  getRefreshToken,
  saveTokens,
} from '../storage/secureTokens';

type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated';

interface AuthContextValue {
  status: AuthStatus;
  deviceId: string | null;
  requestOtp: (email: string) => Promise<string>;
  verifyOtp: (email: string, otp: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [deviceId, setDeviceId] = useState<string | null>(null);

  useEffect(() => {
    setAuthInvalidatedListener(() => {
      stopShiftTracking().catch(() => {});
      setStatus('unauthenticated');
    });
    return () => setAuthInvalidatedListener(null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const id = await getOrCreateDeviceId();
        if (active) setDeviceId(id);

        const [access, refresh] = await Promise.all([getAccessToken(), getRefreshToken()]);
        if (!access && !refresh) {
          if (active) setStatus('unauthenticated');
          return;
        }

        try {
          const session = await apiClient.getAuthSession();
          if (active) {
            setStatus(session.authenticated && session.role === 'employee' ? 'authenticated' : 'unauthenticated');
          }
        } catch (err) {
          // If network fails offline but refresh token exists, allow cached offline workspace
          if (err instanceof CronsApiError && err.status === 401) {
            const refreshed = await refreshAccessTokenSingleFlight();
            if (active) setStatus(refreshed ? 'authenticated' : 'unauthenticated');
          } else {
            if (active) setStatus(refresh ? 'authenticated' : 'unauthenticated');
          }
        }
      } catch {
        if (active) setStatus('unauthenticated');
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const requestOtp = useCallback(async (rawEmail: string): Promise<string> => {
    const parsed = OtpRequestSchema.parse({ email: rawEmail.trim().toLowerCase() });
    const res = await apiClient.requestEmployeeOtp(parsed);
    return res.message;
  }, []);

  const verifyOtp = useCallback(async (rawEmail: string, rawOtp: string): Promise<void> => {
    const id = deviceId || (await getOrCreateDeviceId());
    const payload = OtpVerifySchema.parse({
      email: rawEmail.trim().toLowerCase(),
      otp: rawOtp.trim(),
      platform: 'mobile',
      device_id: id,
      app_version: APP_CONFIG.appVersion,
    });
    const session = await apiClient.verifyEmployeeOtp(payload);
    if (!session.tokens?.access_token || !session.tokens?.refresh_token) {
      throw new Error('Authentication succeeded without mobile token pair.');
    }
    await saveTokens(session.tokens.access_token, session.tokens.refresh_token);
    setStatus('authenticated');
  }, [deviceId]);

  const logout = useCallback(async () => {
    await stopShiftTracking().catch(() => {});
    try {
      await apiClient.logoutSession();
    } catch {
      // Clear local state regardless of network connectivity
    }
    await clearTokens();
    clearAllUserLocalData();
    setStatus('unauthenticated');
  }, []);

  return (
    <AuthContext.Provider value={{ status, deviceId, requestOtp, verifyOtp, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
