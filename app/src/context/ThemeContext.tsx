import React, { createContext, useContext, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { CronsColors } from '@crons/shared';

export interface AppTheme {
  isDark: boolean;
  canvas: string;
  surface: string;
  surfaceSubtle: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryLight: string;
  accentGold: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  info: string;
  infoBg: string;
  toggleTheme: () => void;
}

const ThemeContext = createContext<AppTheme | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme = useColorScheme();
  const [overrideDark, setOverrideDark] = useState<boolean | null>(null);
  const isDark = overrideDark ?? systemScheme === 'dark';

  const value = useMemo<AppTheme>(() => {
    const palette = isDark ? CronsColors.dark : CronsColors.light;
    return {
      isDark,
      canvas: palette.canvas,
      surface: palette.surface,
      surfaceSubtle: palette.surfaceSubtle,
      border: palette.border,
      textPrimary: palette.textPrimary,
      textSecondary: palette.textSecondary,
      textMuted: palette.textMuted,
      primary: isDark ? CronsColors.brand.secondary : CronsColors.brand.primary,
      primaryLight: CronsColors.brand.tintLight,
      accentGold: CronsColors.brand.accentGold,
      success: isDark ? CronsColors.semantic.successDark : CronsColors.semantic.success,
      successBg: isDark ? 'rgba(16,185,129,0.16)' : CronsColors.semantic.successLight,
      warning: isDark ? CronsColors.semantic.warningDark : CronsColors.semantic.warning,
      warningBg: isDark ? 'rgba(245,158,11,0.16)' : CronsColors.semantic.warningLight,
      danger: isDark ? CronsColors.semantic.dangerDark : CronsColors.semantic.danger,
      dangerBg: isDark ? 'rgba(239,68,68,0.16)' : CronsColors.semantic.dangerLight,
      info: isDark ? CronsColors.semantic.infoDark : CronsColors.semantic.info,
      infoBg: isDark ? 'rgba(37,99,235,0.16)' : CronsColors.semantic.infoLight,
      toggleTheme: () => setOverrideDark((prev) => !(prev ?? isDark)),
    };
  }, [isDark]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useAppTheme(): AppTheme {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used within ThemeProvider');
  }
  return ctx;
}
