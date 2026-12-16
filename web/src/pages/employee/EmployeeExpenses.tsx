import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Receipt, Calendar, Hash } from 'lucide-react';
import { formatINR, type CreateExpensePayload } from '@crons/shared';
import toast from 'react-hot-toast';
import {
  PageHeader,
  AppCard,
  StatusBadge,
  EmptyState,
  ErrorState,
  SkeletonList,
} from '../../components/ui/AstryxUI';
import { extractApiError } from '../../utils/api';
import { fetchMyExpenses, createMyExpense } from '../../features/expenses/api/expensesApi';
import { EmployeeExpenseForm } from '../../features/expenses/components/EmployeeExpenseForm';

function nextIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `exp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const EmployeeExpenses: React.FC = () => {
  const queryClient = useQueryClient();

  const expensesQuery = useQuery({
    queryKey: ['myExpenses'],
    queryFn: fetchMyExpenses,
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateExpensePayload) => createMyExpense(payload, nextIdempotencyKey()),
    onSuccess: () => {
      toast.success('Expense claim submitted!');
      queryClient.invalidateQueries({ queryKey: ['myExpenses'] });
    },
    onError: (error) => {
      toast.error(extractApiError(error, 'Failed to submit expense'));
    },
  });

  const expenses = expensesQuery.data || [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Field Claims"
        title="My Expenses"
        subtitle="Submit travel, food, material, and fuel claims with optional bill numbers (no receipt uploads required)."
        icon={Receipt}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 order-2 lg:order-1">
          <AppCard padding={0} className="overflow-hidden">
            <div className="p-5 border-b border-zinc-200/70 dark:border-white/10 flex justify-between items-center bg-zinc-50/60 dark:bg-white/[0.02]">
              <h2 className="font-display font-bold text-lg text-zinc-950 dark:text-zinc-50">
                Recent Submissions
              </h2>
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                {expenses.length} Records
              </span>
            </div>

            {expensesQuery.isLoading ? (
              <div className="p-5">
                <SkeletonList count={4} />
              </div>
            ) : expensesQuery.isError ? (
              <div className="p-5">
                <ErrorState
                  title="Could not load expenses"
                  message={extractApiError(expensesQuery.error)}
                  onRetry={() => expensesQuery.refetch()}
                />
              </div>
            ) : expenses.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Receipt className="w-8 h-8 text-zinc-400" />}
                  title="No expense claims yet"
                  description="Use the form on this page to submit your first reimbursement claim."
                />
              </div>
            ) : (
              <div className="divide-y divide-zinc-200/60 dark:divide-white/8">
                {expenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="p-5 hover:bg-zinc-50/70 dark:hover:bg-white/[0.02] transition-colors flex flex-col sm:flex-row justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
                        <span className="font-display font-semibold text-sm text-zinc-950 dark:text-zinc-50">
                          {exp.category}
                        </span>
                        <StatusBadge status={exp.status || 'PENDING'} />
                        {exp.bill_number && (
                          <span className="inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-300">
                            <Hash className="w-3 h-3" aria-hidden="true" />
                            {exp.bill_number}
                          </span>
                        )}
                      </div>
                      {exp.description && (
                        <p className="text-sm text-zinc-600 dark:text-zinc-300 mb-2 bg-zinc-50 dark:bg-white/[0.03] p-2.5 rounded-xl border border-zinc-200/70 dark:border-white/10">
                          {exp.description}
                        </p>
                      )}
                      <div className="flex items-center font-mono text-xs text-zinc-500 dark:text-zinc-400">
                        <Calendar className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                        {exp.expense_date}
                      </div>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <div className="font-display font-bold text-xl text-zinc-950 dark:text-zinc-50">
                        {formatINR(exp.amount_paise ?? 0)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AppCard>
        </div>

        <div className="order-1 lg:order-2">
          <EmployeeExpenseForm
            isSubmitting={createMutation.isPending}
            onSubmitExpense={(payload) => createMutation.mutateAsync(payload)}
          />
        </div>
      </div>
    </div>
  );
};

export default EmployeeExpenses;
