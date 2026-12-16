import type { ConfigContext, ExpoConfig } from 'expo/config';

const apiBaseUrl =
  process.env.EXPO_PUBLIC_API_URL || 'https://invoice.crons.online/invoice_backend/api/v1';
const appEnv = process.env.EXPO_PUBLIC_APP_ENV || 'production';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Crons Workforce',
  slug: 'crons-workforce',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  android: {
    package: 'online.crons.workforce',
    versionCode: 1,
    allowBackup: false,
    adaptiveIcon: {
      backgroundColor: '#3E0F8D',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    permissions: [
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_LOCATION',
      'android.permission.POST_NOTIFICATIONS',
    ],
    blockedPermissions: [
      'android.permission.CAMERA',
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.ACCESS_BACKGROUND_LOCATION',
    ],
  },
  plugins: [
    'expo-dev-client',
    'expo-secure-store',
    'expo-sqlite',
    [
      'expo-location',
      {
        isAndroidForegroundServiceEnabled: true,
        isAndroidBackgroundLocationEnabled: false,
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
        },
      },
    ],
    './plugins/withAndroidHygiene',
  ],
  extra: {
    apiBaseUrl,
    appEnv,
  },
});
