import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { CloudOff, RefreshCw } from 'lucide-react-native';
import { CronsRadii } from '@crons/shared';
import { useNetworkOutbox } from '../context/NetworkOutboxContext';
import { useAppTheme } from '../context/ThemeContext';

export const OfflineBanner: React.FC = () => {
  const theme = useAppTheme();
  const { isOffline, pendingCount, isSyncing, syncNow } = useNetworkOutbox();

  if (!isOffline && pendingCount === 0) {
    return null;
  }

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: isOffline ? theme.warningBg : theme.infoBg,
          borderColor: isOffline ? theme.warning : theme.info,
        },
      ]}
    >
      <View style={styles.left}>
        <CloudOff size={16} color={isOffline ? theme.warning : theme.info} />
        <View style={styles.copy}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            {isOffline ? 'Offline mode active' : `${pendingCount} queued item${pendingCount === 1 ? '' : 's'} ready`}
          </Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>
            {pendingCount > 0
              ? `${pendingCount} action${pendingCount === 1 ? '' : 's'} queued in local outbox`
              : 'Showing cached read-only records'}
          </Text>
        </View>
      </View>

      {!isOffline && pendingCount > 0 && (
        <Pressable
          onPress={syncNow}
          disabled={isSyncing}
          style={[styles.syncBtn, { backgroundColor: theme.primary }]}
          accessibilityRole="button"
          accessibilityLabel="Sync queued items now"
        >
          {isSyncing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <View style={styles.syncRow}>
              <RefreshCw size={12} color="#FFFFFF" />
              <Text style={styles.syncText}>Sync</Text>
            </View>
          )}
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  copy: {
    flex: 1,
  },
  title: {
    fontSize: 12,
    fontWeight: '700',
  },
  sub: {
    fontSize: 11,
  },
  syncBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: CronsRadii.sm,
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  syncText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
