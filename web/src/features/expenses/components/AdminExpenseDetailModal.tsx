import React, { useState } from 'react';
import { CheckCircle, XCircle, MapPin, Hash, Calendar } from 'lucide-react';
import { formatINR, type Expense, type ExpenseStatus } from '@crons/shared';
import { Button } from '@astryxdesign/core/Button';
import { AppModal, StatusBadge, ConfirmDialog } from '../../../components/ui/AstryxUI';

export interface AdminExpenseDetailModalProps {
  expense: Expense | null;
  onClose: () => void;
  onStatusChange: (arg: { id: number; status: ExpenseStatus }) => Promise<unknown>;
  isUpdating?: boolean;
}

export const AdminExpenseDetailModal: React.FC<AdminExpenseDetailModalProps> = ({
  expense,
  onClose,
  onStatusChange,
  isUpdating = false,
}) => {
  const [confirmAction, setConfirmAction] = useState<'APPROVED' | 'REJECTED' | null>(null);

  const handleConfirm = async (): Promise<void> => {
    if (!expense || !confirmAction) return;
    await onStatusChange({ id: expense.id, status: confirmAction });
    setConfirmAction(null);
  };

  return (
    <>
      <AppModal
        isOpen={Boolean(expense)}
        onClose={onClose}
        title="Expense Claim Details"
        width={520}
        footer={
          expense && (
            <div className="flex flex-col sm:flex-row gap-2.5 w-full">
              {expense.status !== 'APPROVED' && (
                <Button
                  variant="primary"
                  width="100%"
                  icon={<CheckCircle className="w-4 h-4" aria-hidden="true" />}
                  label="Approve Claim"
                  isDisabled={isUpdating}
                  onClick={() => setConfirmAction('APPROVED')}
                />
              )}
              {expense.status !== 'REJECTED' && (
                <Button
                  variant="destructive"
                  width="100%"
                  icon={<XCircle className="w-4 h-4" aria-hidden="true" />}
                  label="Reject Claim"
                  isDisabled={isUpdating}
                  onClick={() => setConfirmAction('REJECTED')}
                />
              )}
              <Button variant="secondary" width="100%" label="Close" onClick={onClose} />
            </div>
          )
        }
      >
        {expense && (
          <div className="space-y-4">
            <div className="flex justify-between items-start gap-4">
              <div>
                <h3 className="font-display font-bold text-lg text-zinc-950 dark:text-zinc-50">
                  {expense.employee_name || `Employee #${expense.emp_id}`}
                </h3>
                <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  Emp Code: {expense.emp_code || 'N/A'} | Claim #{expense.id}
                </p>
              </div>
              <div className="text-right space-y-1.5">
                <p className="font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50">
                  {formatINR(expense.amount_paise ?? 0)}
                </p>
                <div className="flex items-center justify-end gap-2">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    {expense.category}
                  </span>
                  <StatusBadge status={expense.status || 'PENDING'} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-zinc-50 dark:bg-white/[0.03] p-4 rounded-xl border border-zinc-200/70 dark:border-white/10">
              <div>
                <p className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase mb-1">
                  State
                </p>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                  {expense.state || 'N/A'}
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase mb-1">
                  Date (IST)
                </p>
                <p className="font-mono text-sm font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                  {expense.expense_date}
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase mb-1">
                  Bill Number
                </p>
                <p className="font-mono text-sm font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Hash className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                  {expense.bill_number || 'None'}
                </p>
              </div>
            </div>

            <div>
              <p className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase mb-1.5">
                Description
              </p>
              <p className="text-sm text-zinc-700 dark:text-zinc-200 bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/10 p-3 rounded-xl min-h-[56px]">
                {expense.description || (
                  <span className="text-zinc-400 italic">No description provided</span>
                )}
              </p>
            </div>
          </div>
        )}
      </AppModal>

      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirm}
        isLoading={isUpdating}
        destructive={confirmAction === 'REJECTED'}
        title={confirmAction === 'APPROVED' ? 'Approve Expense Claim' : 'Reject Expense Claim'}
        confirmLabel={confirmAction === 'APPROVED' ? 'Approve' : 'Reject'}
        message={
          expense
            ? `${confirmAction === 'APPROVED' ? 'Approve' : 'Reject'} ${formatINR(expense.amount_paise ?? 0)} claimed by ${expense.employee_name || `Employee #${expense.emp_id}`}?`
            : ''
        }
      />
    </>
  );
};

export default AdminExpenseDetailModal;
