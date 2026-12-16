import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IndianRupee, CheckCircle, Clock, Eye, MapPin, Receipt } from 'lucide-react';
import { formatINR, type Expense, type ExpenseStatus } from '@crons/shared';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import toast from 'react-hot-toast';
import {
  PageHeader,
  StatCard,
  DataTable,
  FilterBar,
  StatusBadge,
  ErrorState,
} from '../../components/ui/AstryxUI';
import type { DataTableColumn } from '../../components/ui/DataTable';
import { extractApiError } from '../../utils/api';
import { INDIAN_STATES } from '../../utils/indianStates';
import {
  fetchAllExpenses,
  updateExpenseStatus,
} from '../../features/expenses/api/expensesApi';
import { AdminExpenseDetailModal } from '../../features/expenses/components/AdminExpenseDetailModal';

const STATE_OPTIONS = [
  { value: '', label: 'All States' },
  ...INDIAN_STATES.map((state) => ({ value: state, label: state })),
];

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'PENDING', label: 'Pending Review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
];

function toExpenseStatusFilter(raw: string | null | undefined): ExpenseStatus | 'ALL' {
  if (raw === 'PENDING' || raw === 'APPROVED' || raw === 'REJECTED') {
    return raw;
  }
  return 'ALL';
}

const AdminExpenses: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState<string>('');
  const [stateFilter, setStateFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<ExpenseStatus | 'ALL'>(() =>
    toExpenseStatusFilter(searchParams.get('status')),
  );
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);

  useEffect(() => {
    const paramStatus = searchParams.get('status');
    if (paramStatus === 'ALL' || paramStatus === 'PENDING' || paramStatus === 'APPROVED' || paramStatus === 'REJECTED') {
      setStatusFilter(paramStatus);
    }
  }, [searchParams]);

  const expensesQuery = useQuery({
    queryKey: ['adminExpenses', statusFilter],
    queryFn: () => fetchAllExpenses({ status: statusFilter }),
  });

  const statusMutation = useMutation({
    mutationFn: updateExpenseStatus,
    onSuccess: (_, vars) => {
      toast.success(`Expense marked as ${vars.status}`);
      setSelectedExpense(null);
      queryClient.invalidateQueries({ queryKey: ['adminExpenses'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardOverview'] });
    },
    onError: (error) => {
      toast.error(extractApiError(error, 'Failed to update expense'));
    },
  });

  const filtered = useMemo((): Expense[] => {
    const rows = expensesQuery.data || [];
    const term = search.trim().toLowerCase();
    return rows.filter((exp) => {
      if (stateFilter && exp.state !== stateFilter) return false;
      if (!term) return true;
      const haystack = [
        exp.employee_name,
        exp.emp_code,
        exp.category,
        exp.bill_number,
        exp.description,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [expensesQuery.data, search, stateFilter]);

  const totals = useMemo(() => {
    let total = 0;
    let approved = 0;
    let pending = 0;
    for (const row of filtered) {
      const paise = Number(row.amount_paise || 0);
      total += paise;
      if (row.status === 'APPROVED') approved += paise;
      if (!row.status || row.status === 'PENDING') pending += paise;
    }
    return { total, approved, pending };
  }, [filtered]);

  const handleStatusFilter = (nextStatus: string): void => {
    const clean = toExpenseStatusFilter(nextStatus);
    setStatusFilter(clean);
    if (clean === 'ALL') {
      searchParams.delete('status');
    } else {
      searchParams.set('status', clean);
    }
    setSearchParams(searchParams, { replace: true });
  };

  const columns: ReadonlyArray<DataTableColumn<Expense>> = [
    {
      key: 'employee',
      header: 'Employee',
      render: (exp) => (
        <div>
          <div className="font-semibold text-sm text-zinc-950 dark:text-zinc-50">
            {exp.employee_name || `Employee #${exp.emp_id}`}
          </div>
          <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
            {exp.emp_code || 'N/A'} {exp.bill_number ? `• Bill ${exp.bill_number}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'state',
      header: 'State',
      render: (exp) => (
        <span className="inline-flex items-center gap-1.5 text-sm text-zinc-700 dark:text-zinc-300">
          <MapPin className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          {exp.state || 'N/A'}
        </span>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (exp) => <span className="text-sm font-medium">{exp.category}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      headerClass: 'text-right',
      cellClass: 'text-right font-mono font-semibold text-sm',
      render: (exp) => formatINR(exp.amount_paise ?? 0),
    },
    {
      key: 'date',
      header: 'Date (IST)',
      cellClass: 'font-mono text-xs text-zinc-500 dark:text-zinc-400',
      render: (exp) => exp.expense_date,
    },
    {
      key: 'status',
      header: 'Status',
      headerClass: 'text-center',
      cellClass: 'text-center',
      render: (exp) => <StatusBadge status={exp.status || 'PENDING'} />,
    },
    {
      key: 'action',
      header: 'Action',
      headerClass: 'text-center',
      cellClass: 'text-center',
      render: (exp) => (
        <Button
          variant="secondary"
          size="sm"
          icon={<Eye className="w-3.5 h-3.5" aria-hidden="true" />}
          label="Review"
          onClick={() => setSelectedExpense(exp)}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Money & Approvals"
        title="Expense Approvals"
        subtitle="Review field reimbursements separately from monthly salary calculations."
        icon={Receipt}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Claimed"
          value={formatINR(totals.total)}
          icon={IndianRupee}
        />
        <StatCard
          label="Approved Reimbursements"
          value={formatINR(totals.approved)}
          icon={CheckCircle}
        />
        <StatCard
          label="Pending Review"
          value={formatINR(totals.pending)}
          icon={Clock}
        />
      </div>

      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search employee, code, bill number, description..."
        searchLabel="Search expenses"
        hasActiveFilters={Boolean(search || stateFilter || statusFilter !== 'ALL')}
        onReset={() => {
          setSearch('');
          setStateFilter('');
          handleStatusFilter('ALL');
        }}
      >
        <div className="w-48">
          <Selector
            label="Filter by state"
            isLabelHidden
            value={stateFilter}
            onChange={(val) => setStateFilter(String(val || ''))}
            options={STATE_OPTIONS}
          />
        </div>
        <div className="w-44">
          <Selector
            label="Filter by status"
            isLabelHidden
            value={statusFilter}
            onChange={handleStatusFilter}
            options={STATUS_OPTIONS}
          />
        </div>
      </FilterBar>

      {expensesQuery.isError ? (
        <ErrorState
          title="Could not load expenses"
          message={extractApiError(expensesQuery.error)}
          onRetry={() => expensesQuery.refetch()}
        />
      ) : (
        <DataTable
          caption="Field employee expense claims"
          columns={columns}
          rows={filtered}
          loading={expensesQuery.isLoading}
          emptyIcon={<Receipt className="w-8 h-8 text-zinc-400" />}
          emptyTitle="No expense records match"
          emptyDescription="Adjust filters or wait for employees to submit expense claims."
        />
      )}

      <AdminExpenseDetailModal
        expense={selectedExpense}
        onClose={() => setSelectedExpense(null)}
        onStatusChange={async (vars) => {
          await statusMutation.mutateAsync(vars);
        }}
        isUpdating={statusMutation.isPending}
      />
    </div>
  );
};

export default AdminExpenses;
