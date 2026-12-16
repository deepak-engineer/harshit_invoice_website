import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  LogOut,
  MapPin,
  Moon,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Sun,
  Wallet,
} from 'lucide-react-native';
import {
  CronsApiError,
  CronsRadii,
  formatINR,
  formatIstDateTime,
  toIstDate,
  type CheckInPayload,
  type CheckOutPayload,
} from '@crons/shared';
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { apiClient } from '../api/client';
import { LocationConsentModal } from '../components/LocationConsentModal';
import { StatusBadge } from '../components/StatusBadge';
import { APP_CONFIG } from '../config/env';
import { useAuth } from '../context/AuthContext';
import { useNetworkOutbox } from '../context/NetworkOutboxContext';
import { useAppTheme } from '../context/ThemeContext';
import { useMyAttendance, useMyProfile, useMySalary } from '../hooks/useEmployeeQueries';
import { acquireAccurateGpsFix, type AcquiredFix } from '../services/gpsFix';
import { startShiftTracking, stopShiftTracking, syncTrackingWithAttendance } from '../services/locationTracking';
import { enqueueOutboxItem, hasLocationConsent, setLocationConsent } from '../storage/database';

export const TodayTab: React.FC = () => {
  const theme = useAppTheme();
  const queryClient = useQueryClient();
  const { deviceId, logout } = useAuth();
  const { pendingCount, refreshPendingCount, syncNow } = useNetworkOutbox();

  const profileQ = useMyProfile();
  const attendanceQ = useMyAttendance();
  const salaryQ = useMySalary();

  const [selectedSiteId, setSelectedSiteId] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [approvalOffer, setApprovalOffer] = useState<{
    action: 'check-in' | 'check-out';
    fix: AcquiredFix;
    reason: string;
  } | null>(null);
  const [consentModal, setConsentModal] = useState<{
    visible: boolean;
    pendingAction: 'check-in' | 'check-out' | null;
  }>({ visible: false, pendingAction: null });

  const profile = profileQ.data?.payload ?? null;
  const sites = profile?.sites ?? [];
  const openAttendance = attendanceQ.data?.openRecord ?? null;
  const todayAttendance = attendanceQ.data?.todayRecord ?? null;
  const salary = salaryQ.data?.payload ?? null;

  useEffect(() => {
    const firstSite = sites[0];
    if (!selectedSiteId && firstSite) {
      setSelectedSiteId(firstSite.id);
    }
  }, [sites, selectedSiteId]);

  useEffect(() => {
    if (attendanceQ.data) {
      syncTrackingWithAttendance(attendanceQ.data.openRecord).catch(() => {});
    }
  }, [attendanceQ.data]);

  const ensureLocationPermission = async (action: 'check-in' | 'check-out'): Promise<boolean> => {
    if (!hasLocationConsent()) {
      setConsentModal({ visible: true, pendingAction: action });
      return false;
    }
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status === 'granted') {
      return true;
    }
    const req = await Location.requestForegroundPermissionsAsync();
    if (req.status !== 'granted') {
      Alert.alert(
        'Location Permission Required',
        'Enable foreground location permission in Android settings to verify check-in/check-out.'
      );
      return false;
    }
    return true;
  };

  const executeAttendanceAction = async (
    action: 'check-in' | 'check-out',
    requestApproval: boolean,
    reusedFix?: AcquiredFix
  ) => {
    if (action === 'check-in' && !selectedSiteId) {
      Alert.alert('Select Site', 'Claim and select a site first.');
      return;
    }

    if (!reusedFix) {
      const permitted = await ensureLocationPermission(action);
      if (!permitted) return;
    }

    setSubmitting(true);
    setApprovalOffer(null);

    try {
      const fix = reusedFix ?? (await acquireAccurateGpsFix(setGpsStatus));

      if (!fix.meetsThreshold && !requestApproval) {
        setApprovalOffer({
          action,
          fix,
          reason: `GPS accuracy is ±${Math.round(fix.accuracy_m)}m (server requires <= 50m). Request admin approval?`,
        });
        setGpsStatus(`Low GPS precision (±${Math.round(fix.accuracy_m)}m)`);
        return;
      }

      const clientUuid = Crypto.randomUUID();
      const baseFields = {
        lat: fix.lat,
        lng: fix.lng,
        accuracy_m: fix.accuracy_m,
        is_mock: fix.is_mock,
        captured_at: fix.captured_at,
        client_uuid: clientUuid,
        device_id: deviceId || 'android-unknown',
        app_version: APP_CONFIG.appVersion,
        source: 'android' as const,
        ...(requestApproval ? { request_approval: true } : {}),
      };

      try {
        setGpsStatus(action === 'check-in' ? 'Recording check-in...' : 'Recording check-out...');
        if (action === 'check-in') {
          const payload: CheckInPayload = { ...baseFields, site_id: selectedSiteId! };
          const res = await apiClient.checkInAttendance(payload, { idempotencyKey: clientUuid });
          if (res.attendance?.status === 'OPEN') {
            await startShiftTracking(res.attendance.id);
          }
          Alert.alert('Checked In', res.message || 'Attendance recorded.');
        } else {
          const payload: CheckOutPayload = baseFields;
          const res = await apiClient.checkOutAttendance(payload, { idempotencyKey: clientUuid });
          await stopShiftTracking();
          Alert.alert('Checked Out', res.message || 'Shift closed.');
        }
        setGpsStatus('');
        queryClient.invalidateQueries({ queryKey: ['meAttendance'] });
        queryClient.invalidateQueries({ queryKey: ['meSalary'] });
      } catch (err) {
        if (err instanceof CronsApiError) {
          if ((err.code === 'LOW_GPS_ACCURACY' || err.code === 'DEVICE_MISMATCH') && !requestApproval) {
            setApprovalOffer({ action, fix, reason: err.message });
          } else {
            Alert.alert('Attendance Notice', err.message);
          }
          setGpsStatus(err.message);
          return;
        }

        // Network failure -> enqueue atomically in SQLite outbox with captured_at & client_uuid
        if (action === 'check-in') {
          const payload: CheckInPayload = { ...baseFields, site_id: selectedSiteId! };
          enqueueOutboxItem('CHECK_IN', clientUuid, fix.captured_at, payload);
        } else {
          enqueueOutboxItem('CHECK_OUT', clientUuid, fix.captured_at, baseFields);
          await stopShiftTracking();
        }
        refreshPendingCount();
        setGpsStatus('Queued offline in outbox');
        Alert.alert(
          'Saved Offline',
          'Network unavailable. Your attendance action is queued and will sync automatically when connected.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GPS failed.';
      setGpsStatus(msg);
      Alert.alert('GPS Error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConsentAccept = async () => {
    const pending = consentModal.pendingAction;
    setLocationConsent(true);
    setConsentModal({ visible: false, pendingAction: null });
    const req = await Location.requestForegroundPermissionsAsync();
    if (req.status === 'granted' && pending) {
      executeAttendanceAction(pending, false);
    }
  };

  const completed = !openAttendance && todayAttendance ? todayAttendance : null;
  const earnedSoFar = salary?.net_salary_paise ?? salary?.total_salary_paise ?? 0;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.canvas }]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={attendanceQ.isRefetching || profileQ.isRefetching}
          onRefresh={() => {
            queryClient.invalidateQueries({ queryKey: ['meProfile'] });
            queryClient.invalidateQueries({ queryKey: ['meAttendance'] });
            queryClient.invalidateQueries({ queryKey: ['meSalary'] });
            syncNow();
          }}
        />
      }
    >
      {/* Header */}
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: theme.primary }]}>
              {toIstDate(new Date())} (IST)
            </Text>
            <Text style={[styles.name, { color: theme.textPrimary }]} numberOfLines={1}>
              {profile?.name || 'Field Engineer'}
            </Text>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              {profile?.emp_id || '...'} {profile?.designation ? `• ${profile.designation}` : ''}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              onPress={theme.toggleTheme}
              style={[styles.iconBtn, { borderColor: theme.border }]}
              accessibilityLabel="Toggle dark theme"
            >
              {theme.isDark ? <Sun size={18} color={theme.accentGold} /> : <Moon size={18} color={theme.textSecondary} />}
            </Pressable>
            <Pressable
              onPress={() =>
                Alert.alert('Sign Out', 'Sign out and stop any active location tracking?', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
                ])
              }
              style={[styles.iconBtn, { borderColor: theme.border }]}
              accessibilityLabel="Sign out"
            >
              <LogOut size={18} color={theme.danger} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Month Earnings Strip (Server-Only) */}
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.earningsRow}>
          <View style={[styles.iconPill, { backgroundColor: theme.successBg }]}>
            <Wallet size={20} color={theme.success} />
          </View>
          <View style={styles.earningsText}>
            <Text style={[styles.cardLabel, { color: theme.textSecondary }]}>
              EARNINGS SO FAR THIS MONTH
            </Text>
            <Text style={[styles.earningsVal, { color: theme.textPrimary }]}>
              {formatINR(earnedSoFar)}
            </Text>
            {salary?.as_of ? (
              <Text style={[styles.meta, { color: theme.textMuted }]}>As of {salary.as_of}</Text>
            ) : null}
          </View>
          <StatusBadge
            status={salary?.is_locked ? 'LOCKED' : 'OPEN'}
            label={salary?.is_locked ? 'Locked' : 'Live'}
          />
        </View>
      </View>

      {/* Low Accuracy / Device Mismatch Escalation */}
      {approvalOffer ? (
        <View style={[styles.card, { backgroundColor: theme.warningBg, borderColor: theme.warning }]}>
          <View style={styles.rowGap}>
            <ShieldAlert size={18} color={theme.warning} />
            <Text style={[styles.approvalTitle, { color: theme.textPrimary }]}>
              Admin Approval Required
            </Text>
          </View>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>{approvalOffer.reason}</Text>
          <Pressable
            onPress={() => executeAttendanceAction(approvalOffer.action, true, approvalOffer.fix)}
            disabled={submitting}
            style={[styles.btnSecondaryAction, { backgroundColor: theme.warning }]}
          >
            <Text style={styles.btnWhiteText}>Submit for Admin Review</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Main Attendance Action Card */}
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Today&apos;s Attendance</Text>
          <StatusBadge
            status={openAttendance ? 'OPEN' : completed ? completed.status : 'PENDING'}
            label={openAttendance ? 'Checked In' : completed ? undefined : 'Not Started'}
          />
        </View>

        {sites.length === 0 ? (
          <View style={[styles.noticeBox, { backgroundColor: theme.dangerBg, borderColor: theme.danger }]}>
            <Text style={[styles.noticeText, { color: theme.danger }]}>
              You have no claimed sites yet. Open the Sites tab to pick your branch before checking in.
            </Text>
          </View>
        ) : openAttendance ? (
          <View style={styles.shiftBox}>
            <View style={styles.rowGap}>
              <MapPin size={16} color={theme.primary} />
              <Text style={[styles.siteTitle, { color: theme.textPrimary }]}>
                {openAttendance.site_name || 'Active Branch'}
              </Text>
            </View>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              Started{' '}
              {openAttendance.check_in_time
                ? formatIstDateTime(`${openAttendance.check_in_time.replace(' ', 'T')}Z`)
                : openAttendance.attendance_date}
            </Text>
            <Text style={[styles.meta, { color: theme.info }]}>
              Foreground tracking active until Check Out (14h auto-stop).
            </Text>
            <Pressable
              onPress={() => executeAttendanceAction('check-out', false)}
              disabled={submitting}
              style={[styles.bigActionBtn, { backgroundColor: theme.danger }]}
              accessibilityRole="button"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Navigation size={20} color="#FFFFFF" />
                  <Text style={styles.bigActionText}>CHECK OUT NOW</Text>
                </>
              )}
            </Pressable>
          </View>
        ) : completed ? (
          <View style={styles.completedBox}>
            <CheckCircle2 size={36} color={theme.success} />
            <Text style={[styles.siteTitle, { color: theme.textPrimary }]}>
              Today&apos;s Shift Recorded
            </Text>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              {completed.site_name || 'Assigned Site'} • {Math.floor(completed.working_minutes / 60)}h{' '}
              {completed.working_minutes % 60}m
            </Text>
          </View>
        ) : (
          <View style={styles.shiftBox}>
            <Text style={[styles.cardLabel, { color: theme.textSecondary }]}>SELECT CLAIMED SITE</Text>
            <View style={styles.sitePills}>
              {sites.map((s) => {
                const selected = s.id === selectedSiteId;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => setSelectedSiteId(s.id)}
                    style={[
                      styles.sitePill,
                      {
                        borderColor: selected ? theme.primary : theme.border,
                        backgroundColor: selected ? `${theme.primary}15` : theme.surfaceSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.sitePillTitle,
                        { color: selected ? theme.primary : theme.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {s.name}
                    </Text>
                    <Text style={[styles.meta, { color: theme.textMuted }]}>
                      {s.code} {s.location_status === 'UNVERIFIED' ? '• Unverified pin' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={() => executeAttendanceAction('check-in', false)}
              disabled={submitting || !selectedSiteId}
              style={[styles.bigActionBtn, { backgroundColor: theme.primary }]}
              accessibilityRole="button"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Navigation size={20} color="#FFFFFF" />
                  <Text style={styles.bigActionText}>CHECK IN NOW</Text>
                </>
              )}
            </Pressable>
          </View>
        )}

        {gpsStatus ? (
          <View style={[styles.gpsStatusRow, { borderTopColor: theme.border }]}>
            <Clock size={13} color={theme.textMuted} />
            <Text style={[styles.meta, { color: theme.textSecondary }]}>{gpsStatus}</Text>
          </View>
        ) : null}
      </View>

      {pendingCount > 0 ? (
        <Pressable
          onPress={syncNow}
          style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <View style={styles.rowGap}>
            <RefreshCw size={16} color={theme.info} />
            <Text style={[styles.meta, { color: theme.textPrimary, fontWeight: '700' }]}>
              {pendingCount} outbox action{pendingCount === 1 ? '' : 's'} awaiting sync • Tap to retry
            </Text>
          </View>
        </Pressable>
      ) : null}

      <LocationConsentModal
        visible={consentModal.visible}
        onAccept={handleConsentAccept}
        onDecline={() => setConsentModal({ visible: false, pendingAction: null })}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  card: {
    borderRadius: CronsRadii.lg,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  headerText: { flex: 1, gap: 2 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  name: { fontSize: 20, fontWeight: '800' },
  meta: { fontSize: 12 },
  headerActions: { flexDirection: 'row', gap: 8 },
  iconBtn: { padding: 9, borderRadius: CronsRadii.sm, borderWidth: 1 },
  earningsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconPill: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  earningsText: { flex: 1, gap: 2 },
  cardLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  earningsVal: { fontSize: 22, fontWeight: '900' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  shiftBox: { gap: 12 },
  sitePills: { gap: 8 },
  sitePill: { borderWidth: 1.5, borderRadius: CronsRadii.md, padding: 12, gap: 2 },
  sitePillTitle: { fontSize: 14, fontWeight: '700' },
  bigActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 18,
    borderRadius: CronsRadii.lg,
    marginTop: 4,
  },
  bigActionText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', letterSpacing: 0.6 },
  completedBox: { alignItems: 'center', paddingVertical: 16, gap: 6 },
  siteTitle: { fontSize: 16, fontWeight: '800' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeBox: { borderRadius: CronsRadii.md, borderWidth: 1, padding: 12 },
  noticeText: { fontSize: 13, fontWeight: '600' },
  approvalTitle: { fontSize: 14, fontWeight: '800' },
  btnSecondaryAction: { borderRadius: CronsRadii.md, paddingVertical: 11, alignItems: 'center' },
  btnWhiteText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  gpsStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, paddingTop: 10, marginTop: 4 },
});
