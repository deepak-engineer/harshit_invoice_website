import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { formatINR, type PayrollSummaryEmployee } from '@crons/shared';
import { AppModal, StatusBadge, LoadingView, ErrorState } from '../../../components/ui/AstryxUI';
import { fetchEmployeeSalaryDetail } from '../api/payrollApi';

export interface PayrollEmployeeDetailModalProps {
  employee: PayrollSummaryEmployee | null;
  yearMonth: string;
  onClose: () => void;
  onDownloadPdf: (employee: PayrollSummaryEmployee) => void;
}

export const PayrollEmployeeDetailModal: React.FC<PayrollEmployeeDetailModalProps> = ({
  employee,
  yearMonth,
  onClose,
  onDownloadPdf,
}) => {
  const detailQuery = useQuery({
    queryKey: ['employeeSalaryDetail', employee?.employee_id, yearMonth],
    queryFn: () => {
      if (!employee) throw new Error('Employee not selected');
      return fetchEmployeeSalaryDetail(employee.employee_id, yearMonth);
    },
    enabled: Boolean(employee?.employee_id),
  });

  const data = detailQuery.data;

  return (
    <AppModal
      isOpen={Boolean(employee)}
      onClose={onClose}
      title={employee ? `${employee.employee_name} — ${yearMonth}` : 'Payroll Breakdown'}
      subtitle={employee ? `Emp ID: ${employee.emp_id} • Per-day server payroll breakdown` : ''}
      width={780}
      purpose="info"
      footer={
        <div className="flex justify-between items-center w-full gap-2">
          <Button
            variant="primary"
            size="sm"
            icon={<Download className="w-4 h-4" aria-hidden="true" />}
            label="Payslip PDF"
            isDisabled={!employee}
            onClick={() => employee && onDownloadPdf(employee)}
          />
          <Button variant="secondary" size="sm" label="Close" onClick={onClose} />
        </div>
      }
    >
      {detailQuery.isLoading ? (
        <LoadingView label="Loading daily breakdown..." />
      ) : detailQuery.isError ? (
        <ErrorState
          title="Unable to load employee payslip detail"
          message={detailQuery.error instanceof Error ? detailQuery.error.message : undefined}
          onRetry={() => detailQuery.refetch()}
        />
      ) : data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 p-3">
              <div className="font-mono text-[10px] uppercase text-zinc-500">Gross Salary</div>
              <div className="font-mono font-bold text-sm mt-0.5">{formatINR(data.gross_salary_paise ?? 0)}</div>
            </div>
            <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 p-3">
              <div className="font-mono text-[10px] uppercase text-zinc-500">Adjustments</div>
              <div className="font-mono font-bold text-sm mt-0.5">{formatINR(data.adjustments_paise ?? 0)}</div>
            </div>
            <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 p-3">
              <div className="font-mono text-[10px] uppercase text-zinc-500">Net Payable</div>
              <div className="font-mono font-bold text-sm text-[#3E0F8D] dark:text-[#E4DA72] mt-0.5">
                {formatINR(data.net_salary_paise ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 p-3">
              <div className="font-mono text-[10px] uppercase text-zinc-500">Reimbursements</div>
              <div className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400 mt-0.5">
                {formatINR(data.approved_reimbursements_paise ?? 0)}
              </div>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto custom-scrollbar rounded-xl border border-zinc-200/80 dark:border-white/10">
            <table className="w-full text-left border-collapse text-xs" aria-label="Per-day payroll breakdown">
              <thead>
                <tr className="bg-zinc-50 dark:bg-white/[0.03] border-b border-zinc-200/80 dark:border-white/10 font-mono text-[11px] uppercase text-zinc-600 dark:text-zinc-300">
                  <th scope="col" className="px-3 py-2">Date</th>
                  <th scope="col" className="px-3 py-2">Reason Code</th>
                  <th scope="col" className="px-3 py-2">Notes</th>
                  <th scope="col" className="px-3 py-2 text-right">Daily Rate</th>
                  <th scope="col" className="px-3 py-2 text-right">Earned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                {(data.days || []).map((d) => (
                  <tr key={d.date}>
                    <td className="px-3 py-2 font-mono whitespace-nowrap">{d.date}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={d.reason_code} label={d.reason_code} />
                    </td>
                    <td className="px-3 py-2 text-zinc-600 dark:text-zinc-300">{d.holiday_name || '—'}</td>
                    <td className="px-3 py-2 font-mono text-right">{formatINR(d.effective_daily_paise ?? 0)}</td>
                    <td className="px-3 py-2 font-mono font-semibold text-right">{formatINR(d.earned_paise ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </AppModal>
  );
};

export default PayrollEmployeeDetailModal;
