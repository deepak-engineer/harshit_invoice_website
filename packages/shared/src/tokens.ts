/**
 * Shared Crons design tokens shared across Web (DOM) and Mobile (React Native).
 * Note: UI components are NEVER shared across DOM and React Native — only tokens.
 */

export const CronsColors = {
  brand: {
    primary: '#3E0F8D',
    primaryDark: '#2D096B',
    secondary: '#9564DD',
    accentGold: '#E4DA72',
    tintLight: '#F3EFFF',
    tintBorder: '#D1BFFF',
  },
  semantic: {
    success: '#059669',
    successLight: '#ECFDF5',
    successDark: '#34D399',
    warning: '#D97706',
    warningLight: '#FFFBEB',
    warningDark: '#FBBF24',
    danger: '#DC2626',
    dangerLight: '#FEF2F2',
    dangerDark: '#F87171',
    info: '#2563EB',
    infoLight: '#EFF6FF',
    infoDark: '#60A5FA',
  },
  light: {
    canvas: '#FAFAFA',
    surface: '#FFFFFF',
    surfaceSubtle: '#F4F4F5',
    border: '#E4E4E7',
    textPrimary: '#09090B',
    textSecondary: '#52525B',
    textMuted: '#71717A',
    onPrimary: '#FFFFFF',
  },
  dark: {
    canvas: '#09090B',
    surface: '#121216',
    surfaceSubtle: '#18181B',
    border: '#27272A',
    textPrimary: '#FAFAFA',
    textSecondary: '#D4D4D8',
    textMuted: '#A1A1AA',
    onPrimary: '#FFFFFF',
  },
} as const;

export const CronsSpacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const CronsRadii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;
