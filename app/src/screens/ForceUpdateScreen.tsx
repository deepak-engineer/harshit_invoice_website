import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react-native';
import { CronsRadii, type AppConfigResponse } from '@crons/shared';
import { APP_CONFIG } from '../config/env';
import { useAppTheme } from '../context/ThemeContext';

interface Props {
  config: AppConfigResponse | null;
  requiresUpdate: boolean;
  onRetry: () => void;
}

export const ForceUpdateScreen: React.FC<Props> = ({ config, requiresUpdate, onRetry }) => {
  const theme = useAppTheme();
  const isMaint = Boolean(config?.maintenance);

  const openDownloads = () => {
    Linking.openURL('https://invoice.crons.online').catch(() => {});
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.canvas }]}>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={[styles.iconBox, { backgroundColor: theme.warningBg }]}>
          {isMaint ? <AlertTriangle size={28} color={theme.warning} /> : <Download size={28} color={theme.primary} />}
        </View>

        <Text style={[styles.title, { color: theme.textPrimary }]}>
          {isMaint ? 'Scheduled Maintenance' : 'App Update Required'}
        </Text>

        <Text style={[styles.body, { color: theme.textSecondary }]}>
          {isMaint
            ? config?.maintenance_message || 'Crons Workforce is currently undergoing maintenance. Please retry shortly.'
            : `Installed version v${APP_CONFIG.appVersion} is below the required minimum v${config?.min_app_version}. Please update to continue recording attendance and field claims.`}
        </Text>

        {requiresUpdate && !isMaint ? (
          <Pressable
            onPress={openDownloads}
            style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
            accessibilityRole="button"
          >
            <Download size={16} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Open Crons Portal</Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={onRetry}
          style={[styles.secondaryBtn, { borderColor: theme.border }]}
          accessibilityRole="button"
        >
          <RefreshCw size={16} color={theme.textPrimary} />
          <Text style={[styles.secondaryBtnText, { color: theme.textPrimary }]}>Check Again</Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    borderRadius: CronsRadii.xl,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 8,
  },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: CronsRadii.md,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: CronsRadii.md,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
