import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ChevronLeft, ChevronRight, Lock, Wallet } from 'lucide-react-native';
import {
  CronsRadii,
  formatINR,
  getCurrentIstMonth,
  type PayrollDayBreakdown,
} from '@crons/shared';
import { StatusBadge } from '../components/StatusBadge';
import { useAppTheme } from '../context/ThemeContext';
import { useMySalary } from '../hooks/useEmployeeQueries';

function shiftMonth(yearMonth: string, delta: number): string {
  const [rawY, rawM] = yearMonth.split('-').map(Number);
  const y = rawY && !Number.isNaN(rawY) ? rawY : new Date().getUTCFullYear();
  const m = rawM && !Number.isNaN(rawM) ? rawM : 1;
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const SalaryTab: React.FC = () => {
  const theme = useAppTheme();
  const [yearMonth, setYearMonth] = useState(() => getCurrentIstMonth());
  const salaryQ = useMySalary(yearMonth);

  const salary = salaryQ.data?.payload ?? null;
  const days = salary?.days ?? [];

  const renderDay = ({ item }: { item: PayrollDayBreakdown }) => (
    <View style={[styles.dayRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.dayLeft}>
        <Text style={[styles.dayDate, { color: theme.textPrimary }]}>
          {item.date} ({item.day_of_week})
        </Text>
        {item.holiday_name ? (
          <Text style={[styles.meta, { color: theme.info }]}>{item.holiday_name}</Text>
        ) : null}
        <View style={styles.dayBadgeWrap}>
          <StatusBadge status={item.reason_code} />
        </View>
      </View>
      <Text style={[styles.dayAmt, { color: theme.textPrimary }]}>
        {formatINR(item.earned_paise ?? 0)}
      </Text>
    </View>
  );

  const header = (
    <View style={styles.headerBlock}>
      {/* Month selector */}
      <View style={[styles.monthBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Pressable
          onPress={() => setYearMonth((m) => shiftMonth(m, -1))}
          style={[styles.navBtn, { borderColor: theme.border }]}
          accessibilityLabel="Previous month"
        >
          <ChevronLeft size={18} color={theme.textPrimary} />
        </Pressable>
        <Text style={[styles.monthText, { color: theme.textPrimary }]}>{yearMonth}</Text>
        <Pressable
          onPress={() => setYearMonth((m) => shiftMonth(m, 1))}
          style={[styles.navBtn, { borderColor: theme.border }]}
          accessibilityLabel="Next month"
        >
          <ChevronRight size={18} color={theme.textPrimary} />
        </Pressable>
      </View>

      {salary ? (
        <View style={[styles.summaryCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.summaryTop}>
            <View style={styles.rowGap}>
              <Wallet size={20} color={theme.primary} />
              <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>NET PAYROLL</Text>
            </View>
            <StatusBadge
              status={salary.is_locked ? 'LOCKED' : 'OPEN'}
              label={salary.is_locked ? 'Locked Snapshot' : 'Live Estimate'}
            />
          </View>

          <Text style={[styles.netVal, { color: theme.primary }]}>
            {formatINR(salary.net_salary_paise ?? salary.total_salary_paise ?? 0)}
          </Text>

          {salary.is_locked && salary.locked_at ? (
            <View style={[styles.lockBanner, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
              <Lock size={13} color={theme.textSecondary} />
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                Finalized snapshot locked at {salary.locked_at}
              </Text>
            </View>
          ) : salary.as_of ? (
            <Text style={[styles.meta, { color: theme.textMuted }]}>As of {salary.as_of}</Text>
          ) : null}

          <View style={styles.grid}>
            <View style={[styles.statBox, { backgroundColor: theme.surfaceSubtle }]}>
              <Text style={[styles.statLabel, { color: theme.textMuted }]}>GROSS</Text>
              <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                {formatINR(salary.gross_salary_paise ?? 0)}
              </Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: theme.surfaceSubtle }]}>
              <Text style={[styles.statLabel, { color: theme.textMuted }]}>ADJUSTMENTS</Text>
              <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                {formatINR(salary.adjustments_paise ?? 0)}
              </Text>
            </View>
          </View>

          <View style={[styles.reimbRow, { backgroundColor: theme.successBg }]}>
            <Text style={[styles.meta, { color: theme.textPrimary, fontWeight: '700' }]}>
              Approved Reimbursements (Separate)
            </Text>
            <Text style={[styles.statVal, { color: theme.success }]}>
              {formatINR(salary.approved_reimbursements_paise ?? 0)}
            </Text>
          </View>

          <Text style={[styles.countsLine, { color: theme.textSecondary }]}>
            Present: {salary.present_days} • Half: {salary.half_days} • Holidays:{' '}
            {salary.holiday_days ?? 0} • Absent: {salary.absent_days}
          </Text>
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Daily Breakdown</Text>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.canvas }]}>
      {salaryQ.isLoading && !salary ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : (
        <FlatList
          data={days}
          keyExtractor={(item) => item.date}
          renderItem={renderDay}
          ListHeaderComponent={header}
          contentContainerStyle={styles.listContent}
          onRefresh={() => salaryQ.refetch()}
          refreshing={salaryQ.isRefetching}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={[styles.meta, { color: theme.textMuted }]}>
                No payable days recorded for {yearMonth}.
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
  listContent: { padding: 14, gap: 8, paddingBottom: 32 },
  headerBlock: { gap: 12, marginBottom: 4 },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: CronsRadii.lg,
    borderWidth: 1,
    padding: 10,
  },
  navBtn: { padding: 8, borderRadius: CronsRadii.sm, borderWidth: 1 },
  monthText: { fontSize: 16, fontWeight: '800' },
  summaryCard: { borderRadius: CronsRadii.lg, borderWidth: 1, padding: 16, gap: 10 },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  netVal: { fontSize: 28, fontWeight: '900' },
  lockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: CronsRadii.sm,
    padding: 8,
  },
  grid: { flexDirection: 'row', gap: 10 },
  statBox: { flex: 1, borderRadius: CronsRadii.md, padding: 10, gap: 3 },
  statLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  statVal: { fontSize: 14, fontWeight: '800' },
  reimbRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: CronsRadii.md,
    padding: 10,
  },
  countsLine: { fontSize: 12, fontWeight: '600' },
  sectionTitle: { fontSize: 15, fontWeight: '800', marginTop: 4 },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: CronsRadii.md,
    borderWidth: 1,
    padding: 12,
  },
  dayLeft: { flex: 1, gap: 4 },
  dayDate: { fontSize: 13, fontWeight: '700' },
  dayBadgeWrap: { marginTop: 2 },
  dayAmt: { fontSize: 15, fontWeight: '800' },
  meta: { fontSize: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
});
