import React from 'react';
import { Users, Wallet, TrendingUp, AlertTriangle, Receipt } from 'lucide-react';
import { formatINR, type PayrollSummaryResponse } from '@crons/shared';
import { StatCard } from '../../../components/ui/AstryxUI';

export interface PayrollTotalsStripProps {
  summary?: PayrollSummaryResponse | null;
}

export const PayrollTotalsStrip: React.FC<PayrollTotalsStripProps> = ({ summary }) => {
  const totals = summary?.totals;
  const pending = Number(summary?.pending_review_count || 0);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
      <StatCard
        label="Employees"
        value={totals?.employee_count ?? 0}
        icon={Users}
        hint={summary?.period_status || 'OPEN'}
      />
      <StatCard
        label="Gross Payroll"
        value={formatINR(totals?.gross_salary_paise ?? 0)}
        icon={Wallet}
      />
      <StatCard
        label="Net Payable"
        value={formatINR(totals?.net_salary_paise ?? 0)}
        icon={TrendingUp}
        hint="AUTHORITATIVE"
      />
      <StatCard
        label="Reimbursements (Sep.)"
        value={formatINR(totals?.approved_reimbursements_paise ?? 0)}
        icon={Receipt}
        subvalue="Not merged into salary"
      />
      <StatCard
        label="Pending Reviews"
        value={pending}
        icon={AlertTriangle}
        hint={pending > 0 ? 'BLOCKS LOCK' : 'READY TO LOCK'}
        to={pending > 0 ? '/admin/attendance?tab=review' : undefined}
      />
    </div>
  );
};

export default PayrollTotalsStrip;
