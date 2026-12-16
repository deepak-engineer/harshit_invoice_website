import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react-native';
import {
  CreateExpenseSchema,
  CronsApiError,
  CronsRadii,
  ExpenseCategories,
  formatINR,
  paiseFromRupeesString,
  toIstDate,
  type ExpenseCategory,
} from '@crons/shared';
import * as Crypto from 'expo-crypto';
import { apiClient } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { useNetworkOutbox } from '../context/NetworkOutboxContext';
import { useAppTheme } from '../context/ThemeContext';
import { useMyExpenses } from '../hooks/useEmployeeQueries';
import { enqueueOutboxItem, listAllOutboxItems } from '../storage/database';

const CATEGORIES: readonly ExpenseCategory[] = [
  ExpenseCategories.TRAVEL,
  ExpenseCategories.FOOD,
  ExpenseCategories.MATERIAL,
  ExpenseCategories.FUEL,
  ExpenseCategories.OTHER,
];

export const ExpensesTab: React.FC = () => {
  const theme = useAppTheme();
  const queryClient = useQueryClient();
  const { refreshPendingCount, syncNow } = useNetworkOutbox();
  const expensesQ = useMyExpenses();

  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>(ExpenseCategories.TRAVEL);
  const [expenseDate, setExpenseDate] = useState(() => toIstDate(new Date()));
  const [billNumber, setBillNumber] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const pendingExpenses = useMemo(() => {
    return listAllOutboxItems()
      .filter((item) => item.kind === 'EXPENSE_CREATE')
      .flatMap((item) => {
        try {
          const parsed = CreateExpenseSchema.safeParse(JSON.parse(item.payload_json));
          if (!parsed.success) {
            return [];
          }
          return [
            {
              outboxId: item.id,
              status: item.status === 'FAILED_PERMANENT' ? 'REJECTED' : 'PENDING',
              label: item.status === 'FAILED_PERMANENT' ? 'Sync Error' : 'Queued Offline',
              error: item.last_error,
              ...parsed.data,
            },
          ];
        } catch {
          return [];
        }
      });
  }, [expensesQ.dataUpdatedAt, submitting]);

  const handleSubmit = async () => {
    let paise = 0;
    try {
      paise = paiseFromRupeesString(amount);
    } catch {
      Alert.alert('Invalid Amount', 'Enter valid INR amount (e.g. 250 or 250.50).');
      return;
    }

    const parsed = CreateExpenseSchema.safeParse({
      category,
      amount_paise: paise,
      expense_date: expenseDate.trim(),
      bill_number: billNumber.trim() ? billNumber.trim() : null,
      description: description.trim() ? description.trim() : undefined,
    });

    if (!parsed.success) {
      Alert.alert('Validation Error', parsed.error.issues[0]?.message || 'Check your inputs.');
      return;
    }

    const clientUuid = Crypto.randomUUID();
    const capturedAt = new Date().toISOString();
    setSubmitting(true);

    try {
      await apiClient.createMyExpense(parsed.data, { idempotencyKey: clientUuid });
      Alert.alert('Submitted', 'Expense claim recorded.');
      setAmount('');
      setBillNumber('');
      setDescription('');
      queryClient.invalidateQueries({ queryKey: ['meExpenses'] });
    } catch (err) {
      if (err instanceof CronsApiError) {
        Alert.alert('Cannot Submit Expense', err.message);
        return;
      }
      enqueueOutboxItem('EXPENSE_CREATE', clientUuid, capturedAt, parsed.data);
      refreshPendingCount();
      setAmount('');
      setBillNumber('');
      setDescription('');
      Alert.alert(
        'Queued Offline',
        'Expense claim saved in your SQLite outbox and will sync automatically when online.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.canvas }]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={expensesQ.isRefetching}
          onRefresh={() => {
            expensesQ.refetch();
            syncNow();
          }}
        />
      }
      keyboardShouldPersistTaps="handled"
    >
      {/* Submission Form (No camera/image uploads) */}
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>Submit Expense Claim</Text>
        <Text style={[styles.meta, { color: theme.textSecondary }]}>
          Receipt photos are disabled. Enter optional bill number for reference.
        </Text>

        <Text style={[styles.label, { color: theme.textSecondary }]}>CATEGORY</Text>
        <View style={styles.catGrid}>
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => setCategory(cat)}
                style={[
                  styles.catChip,
                  {
                    borderColor: active ? theme.primary : theme.border,
                    backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                  },
                ]}
              >
                <Text style={[styles.catText, { color: active ? '#FFFFFF' : theme.textPrimary }]}>
                  {cat}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.label, { color: theme.textSecondary }]}>AMOUNT (INR)</Text>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          placeholder="e.g. 450.00"
          placeholderTextColor={theme.textMuted}
          keyboardType="decimal-pad"
          style={[styles.input, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle, color: theme.textPrimary }]}
        />

        <Text style={[styles.label, { color: theme.textSecondary }]}>DATE (YYYY-MM-DD IST)</Text>
        <TextInput
          value={expenseDate}
          onChangeText={setExpenseDate}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle, color: theme.textPrimary }]}
        />

        <Text style={[styles.label, { color: theme.textSecondary }]}>BILL NUMBER (OPTIONAL)</Text>
        <TextInput
          value={billNumber}
          onChangeText={setBillNumber}
          placeholder="e.g. INV-2026-041"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle, color: theme.textPrimary }]}
        />

        <Text style={[styles.label, { color: theme.textSecondary }]}>DESCRIPTION</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Travel details, branch code, purpose..."
          placeholderTextColor={theme.textMuted}
          multiline
          numberOfLines={3}
          style={[styles.textarea, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle, color: theme.textPrimary }]}
        />

        <Pressable
          onPress={handleSubmit}
          disabled={submitting}
          style={[styles.submitBtn, { backgroundColor: theme.primary }]}
          accessibilityRole="button"
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Send size={16} color="#FFFFFF" />
              <Text style={styles.submitText}>Submit Claim</Text>
            </>
          )}
        </Pressable>
      </View>

      {/* Queued Offline */}
      {pendingExpenses.map((q) => (
        <View
          key={`outbox-${q.outboxId}`}
          style={[styles.claimCard, { backgroundColor: theme.warningBg, borderColor: theme.warning }]}
        >
          <View style={styles.claimTop}>
            <Text style={[styles.claimTitle, { color: theme.textPrimary }]}>{q.category}</Text>
            <Text style={[styles.claimAmt, { color: theme.textPrimary }]}>
              {formatINR(q.amount_paise)}
            </Text>
          </View>
          <View style={styles.claimTop}>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              {q.expense_date} {q.bill_number ? `• Bill ${q.bill_number}` : ''}
            </Text>
            <StatusBadge status={q.status} label={q.label} />
          </View>
          {q.error ? <Text style={[styles.meta, { color: theme.danger }]}>{q.error}</Text> : null}
        </View>
      ))}

      {/* Server History */}
      <Text style={[styles.sectionHeader, { color: theme.textPrimary }]}>Recent Claims</Text>
      {(expensesQ.data?.payload ?? []).map((exp) => (
        <View
          key={exp.id}
          style={[styles.claimCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <View style={styles.claimTop}>
            <Text style={[styles.claimTitle, { color: theme.textPrimary }]}>{exp.category}</Text>
            <Text style={[styles.claimAmt, { color: theme.textPrimary }]}>
              {formatINR(exp.amount_paise ?? 0)}
            </Text>
          </View>
          <View style={styles.claimTop}>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              {exp.expense_date} {exp.bill_number ? `• Bill ${exp.bill_number}` : ''}
            </Text>
            <StatusBadge status={exp.status} />
          </View>
          {exp.description ? (
            <Text style={[styles.meta, { color: theme.textSecondary }]}>{exp.description}</Text>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 32 },
  card: { borderRadius: CronsRadii.lg, borderWidth: 1, padding: 16, gap: 10 },
  title: { fontSize: 17, fontWeight: '800' },
  meta: { fontSize: 12 },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 0.9, marginTop: 2 },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catChip: { borderWidth: 1, borderRadius: CronsRadii.full, paddingHorizontal: 12, paddingVertical: 7 },
  catText: { fontSize: 12, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: CronsRadii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: CronsRadii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 74,
    textAlignVertical: 'top',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: CronsRadii.md,
    marginTop: 4,
  },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  sectionHeader: { fontSize: 15, fontWeight: '800', marginTop: 4 },
  claimCard: { borderRadius: CronsRadii.md, borderWidth: 1, padding: 13, gap: 6 },
  claimTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  claimTitle: { fontSize: 14, fontWeight: '800' },
  claimAmt: { fontSize: 15, fontWeight: '900' },
});
