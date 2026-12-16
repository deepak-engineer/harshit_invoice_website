import * as Application from 'expo-application';
import Constants from 'expo-constants';

const extraApiUrl = Constants.expoConfig?.extra?.apiBaseUrl;
const extraAppEnv = Constants.expoConfig?.extra?.appEnv;

export const APP_CONFIG = {
  apiBaseUrl: (
    process.env.EXPO_PUBLIC_API_URL ||
    (typeof extraApiUrl === 'string' ? extraApiUrl : undefined) ||
    'https://invoice.crons.online/invoice_backend/api/v1'
  ).replace(/\/+$/, ''),
  appEnv:
    process.env.EXPO_PUBLIC_APP_ENV ||
    (typeof extraAppEnv === 'string' ? extraAppEnv : undefined) ||
    'production',
  appVersion:
    Application.nativeApplicationVersion ||
    Constants.expoConfig?.version ||
    '1.0.0',
} as const;

export function parseSemver(version: string): [number, number, number] {
  const parts = String(version || '0.0.0')
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function isVersionOutdated(currentVersion: string, minRequiredVersion: string): boolean {
  const [cMaj, cMin, cPatch] = parseSemver(currentVersion);
  const [mMaj, mMin, mPatch] = parseSemver(minRequiredVersion);

  if (cMaj !== mMaj) return cMaj < mMaj;
  if (cMin !== mMin) return cMin < mMin;
  return cPatch < mPatch;
}
