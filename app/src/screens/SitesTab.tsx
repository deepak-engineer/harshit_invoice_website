import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, MapPin, Search, X } from 'lucide-react-native';
import { CronsApiError, CronsRadii, SiteTabs, type SiteSummary } from '@crons/shared';
import * as Crypto from 'expo-crypto';
import { apiClient } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { useAppTheme } from '../context/ThemeContext';
import { readCache, writeCache } from '../storage/database';

type TabKey = 'free' | 'mine' | 'locked';

const TABS: { key: TabKey; label: string }[] = [
  { key: SiteTabs.FREE, label: 'Free' },
  { key: SiteTabs.MINE, label: 'Mine' },
  { key: SiteTabs.LOCKED, label: 'Locked' },
];

export const SitesTab: React.FC = () => {
  const theme = useAppTheme();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<TabKey>('free');
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');

  const sitesQuery = useQuery({
    queryKey: ['mySitesDir', tab, search, stateFilter],
    queryFn: async () => {
      const cacheKey = `sites_${tab}`;
      try {
        const res = await apiClient.listMySites({
          tab,
          search: search.trim() || undefined,
          state: stateFilter.trim() || undefined,
          per_page: 50,
        });
        if (!search && !stateFilter) {
          writeCache(cacheKey, res.data);
        }
        return res.data;
      } catch (err) {
        const cached = readCache<SiteSummary[]>(cacheKey);
        if (cached) {
          return cached.data;
        }
        throw err;
      }
    },
  });

  const claimMutation = useMutation({
    mutationFn: (siteId: number) =>
      apiClient.claimMySite(siteId, { idempotencyKey: Crypto.randomUUID() }),
    onSuccess: (res) => {
      Alert.alert('Site Claimed', res.message || 'Site added to your active list.');
      queryClient.invalidateQueries({ queryKey: ['mySitesDir'] });
      queryClient.invalidateQueries({ queryKey: ['meProfile'] });
    },
    onError: (err) => {
      const msg = err instanceof CronsApiError ? err.message : 'Unable to claim site.';
      Alert.alert('Cannot Claim Site', msg);
      queryClient.invalidateQueries({ queryKey: ['mySitesDir'] });
    },
  });

  const releaseMutation = useMutation({
    mutationFn: (siteId: number) =>
      apiClient.releaseMySite(siteId, { idempotencyKey: Crypto.randomUUID() }),
    onSuccess: (res) => {
      Alert.alert('Site Released', res.message || 'Site released back to pool.');
      queryClient.invalidateQueries({ queryKey: ['mySitesDir'] });
      queryClient.invalidateQueries({ queryKey: ['meProfile'] });
    },
    onError: (err) => {
      const msg = err instanceof CronsApiError ? err.message : 'Unable to release site.';
      Alert.alert('Release Failed', msg);
    },
  });

  const rows = useMemo(() => sitesQuery.data ?? [], [sitesQuery.data]);
  const mutating = claimMutation.isPending || releaseMutation.isPending;

  const renderItem = ({ item }: { item: SiteSummary }) => (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.rowTop}>
        <View style={styles.siteInfo}>
          <Text style={[styles.siteName, { color: theme.textPrimary }]}>{item.name}</Text>
          <Text style={[styles.codeText, { color: theme.primary }]}>BRANCH: {item.code}</Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {item.city ? `${item.city}, ` : ''}
            {item.state || item.address || 'Location not specified'}
          </Text>
          {item.team_name ? (
            <Text style={[styles.meta, { color: theme.info }]}>Team Pool: {item.team_name}</Text>
          ) : null}
          {item.is_locked_for_me && item.lock_reason ? (
            <Text style={[styles.meta, { color: theme.warning }]}>{item.lock_reason}</Text>
          ) : null}
        </View>
        <StatusBadge
          status={item.location_status || 'UNVERIFIED'}
          label={item.location_status === 'VERIFIED' ? 'Verified' : 'Unverified Pin'}
        />
      </View>

      <View style={styles.rowBottom}>
        {item.is_claimed_by_me ? (
          <Pressable
            onPress={() =>
              Alert.alert('Release Site', `Release ${item.name} (${item.code}) back to the pool?`, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Release', style: 'destructive', onPress: () => releaseMutation.mutate(item.id) },
              ])
            }
            disabled={mutating}
            style={[styles.btnOutline, { borderColor: theme.danger }]}
          >
            <Text style={[styles.btnOutlineText, { color: theme.danger }]}>Release Site</Text>
          </Pressable>
        ) : item.is_locked_for_me ? (
          <View style={[styles.lockedPill, { backgroundColor: theme.surfaceSubtle }]}>
            <Lock size={14} color={theme.textMuted} />
            <Text style={[styles.meta, { color: theme.textMuted }]}>Locked</Text>
          </View>
        ) : (
          <Pressable
            onPress={() => claimMutation.mutate(item.id)}
            disabled={mutating}
            style={[styles.btnPrimary, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.btnPrimaryText}>Claim Site</Text>
          </Pressable>
        )}
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.canvas }]}>
      <View style={[styles.controls, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.tabRow}>
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => setTab(t.key)}
                style={[
                  styles.tabPill,
                  {
                    backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text style={[styles.tabLabel, { color: active ? '#FFFFFF' : theme.textSecondary }]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.searchRow, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle }]}>
          <Search size={15} color={theme.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search branch code or site name..."
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.textPrimary }]}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} accessibilityLabel="Clear search">
              <X size={15} color={theme.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <View style={[styles.searchRow, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle }]}>
          <MapPin size={15} color={theme.textMuted} />
          <TextInput
            value={stateFilter}
            onChangeText={setStateFilter}
            placeholder="Filter by state (e.g. Madhya Pradesh)..."
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.textPrimary }]}
          />
          {stateFilter ? (
            <Pressable onPress={() => setStateFilter('')} accessibilityLabel="Clear state filter">
              <X size={15} color={theme.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {sitesQuery.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          onRefresh={() => sitesQuery.refetch()}
          refreshing={sitesQuery.isRefetching}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={[styles.meta, { color: theme.textMuted }]}>
                No sites found in the {tab} tab.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  controls: { padding: 14, borderBottomWidth: 1, gap: 10 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: CronsRadii.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  tabLabel: { fontSize: 13, fontWeight: '700' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: CronsRadii.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 13, padding: 0 },
  listContent: { padding: 14, gap: 12, paddingBottom: 32 },
  card: { borderRadius: CronsRadii.lg, borderWidth: 1, padding: 14, gap: 12 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  siteInfo: { flex: 1, gap: 3 },
  siteName: { fontSize: 15, fontWeight: '800' },
  codeText: { fontSize: 12, fontWeight: '700' },
  meta: { fontSize: 12 },
  rowBottom: { flexDirection: 'row', justifyContent: 'flex-end' },
  btnPrimary: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: CronsRadii.md },
  btnPrimaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  btnOutline: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: CronsRadii.md, borderWidth: 1 },
  btnOutlineText: { fontSize: 13, fontWeight: '700' },
  lockedPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: CronsRadii.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
});
