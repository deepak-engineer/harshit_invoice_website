import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const KEY_ACCESS_TOKEN = 'crons.access_token';
const KEY_REFRESH_TOKEN = 'crons.refresh_token';
const KEY_DEVICE_ID = 'crons.device_id';

const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export async function getAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY_ACCESS_TOKEN, STORE_OPTIONS);
}

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY_REFRESH_TOKEN, STORE_OPTIONS);
}

export async function saveTokens(accessToken: string, refreshToken: string): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(KEY_ACCESS_TOKEN, accessToken, STORE_OPTIONS),
    SecureStore.setItemAsync(KEY_REFRESH_TOKEN, refreshToken, STORE_OPTIONS),
  ]);
}

export async function clearTokens(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEY_ACCESS_TOKEN, STORE_OPTIONS),
    SecureStore.deleteItemAsync(KEY_REFRESH_TOKEN, STORE_OPTIONS),
  ]);
}

export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_DEVICE_ID, STORE_OPTIONS);
  if (existing && existing.length >= 8) {
    return existing;
  }
  const fresh = `android-${Crypto.randomUUID()}`;
  await SecureStore.setItemAsync(KEY_DEVICE_ID, fresh, STORE_OPTIONS);
  return fresh;
}
