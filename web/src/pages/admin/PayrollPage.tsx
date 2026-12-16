import React from 'react';
import {
  Wallet,
  ChevronLeft,
  ChevronRight,
  Lock,
  Unlock,
  Download,
  Settings,
  Upload,
  Calendar,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Selector } from '@astryxdesign/core/Selector';
import { Banner } from '@astryxdesign/core/Banner';
import { formatINR, type PayrollSummaryEmployee } from '@crons/shared';
import {
  PageHeader,
  FilterBar,
  DataTable,
  StatusBadge,
  ErrorState,
  ConfirmDialog,
  SkeletonCardGrid,
  SkeletonTable,
} from '../../components/ui/AstryxUI';
import type { DataTableColumn } from '../../components/ui/DataTable';
import { extractApiError } from '../../utils/api';
import { INDIAN_STATES } from '../../utils/indianStates';
import { usePayrollPage } from '../../features/payroll/hooks/usePayrollPage';
import { PayrollTotalsStrip } from '../../features/payroll/components/PayrollTotalsStrip';
import { PayrollEmployeeDetailModal } from '../../features/payroll/components/PayrollEmployeeDetailModal';
import { PayrollAdjustmentModal } from '../../features/payroll/components/PayrollAdjustmentModal';
import { PayrollSettingsModal } from '../../features/payroll/components/PayrollSettingsModal';
import { HolidayCsvModal } from '../../features/payroll/components/HolidayCsvModal';
import { UnlockPeriodModal } from '../../features/payroll/components/UnlockPeriodModal';

const PayrollPage: React.FC = () => {
  const isSuperAdmin = localStorage.getItem('is_super_admin') === 'true';
  const [confirmLockOpen, setConfirmLockOpen] = React.useState<boolean>(false);
  const p = usePayrollPage();

  const stateOptions = [
    { value: '', label: 'All States' },
    ...INDIAN_STATES.map((s) => ({ value: s, label: s })),
  ];

  const columns: ReadonlyArray<DataTableColumn<PayrollSummaryEmployee>> = [
    {
      key: 'employee',
      header: 'Employee',
      render: (r) => (
        <div>
          <div className="font-semibold text-zinc-950 dark:text-zinc-50">{r.employee_name}</div>
          <div className="font-mono text-xs text-zinc-600 dark:text-zinc-300">
            {r.emp_id} {r.holiday_state_code ? `• ${r.holiday_state_code}` : ''}
          </div>
        </div>
      ),
    },
    { key: 'present_days', header: 'Present', cellClass: 'font-mono text-center' },
    { key: 'half_days', header: 'Half', cellClass: 'font-mono text-center' },
    { key: 'holiday_days', header: 'Holidays', cellClass: 'font-mono text-center' },
    { key: 'absent_days', header: 'Absent', cellClass: 'font-mono text-center' },
    { key: 'gross', header: 'Gross', cellClass: 'font-mono', render: (r) => formatINR(r.gross_salary_paise) },
    { key: 'adj', header: 'Adjustments', cellClass: 'font-mono', render: (r) => formatINR(r.adjustments_paise) },
    {
      key: 'net',
      header: 'Net Salary',
      cellClass: 'font-mono font-bold text-[#3E0F8D] dark:text-[#E4DA72]',
      render: (r) => formatINR(r.net_salary_paise),
    },
    {
      key: 'reimb',
      header: 'Reimbursements',
      cellClass: 'font-mono text-emerald-700 dark:text-emerald-400',
      render: (r) => formatINR(r.approved_reimbursements_paise),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClass: 'text-right',
      cellClass: 'text-right whitespace-nowrap',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <Button variant="secondary" size="sm" icon={<Calendar className="w-3.5 h-3.5" aria-hidden="true" />} label="Calendar" onClick={() => p.setDrillEmployee(r)} />
          <Button
            variant="secondary"
            size="sm"
            icon={<SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />}
            label="Adjust"
            isDisabled={Boolean(p.summary?.is_locked)}
            onClick={() => p.setAdjustEmployee(r)}
          />
          <IconButton
            variant="secondary"
            size="sm"
            label={`Download payslip PDF for ${r.employee_name}`}
            icon={<Download className="w-3.5 h-3.5" />}
            onClick={() => p.handlePayslip(r)}
          />
        </div>
      ),
    },
  ];

  if (p.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonCardGrid count={5} />
        <SkeletonTable rows={6} columns={9} />
      </div>
    );
  }

  if (p.isError) {
    return <ErrorState title="Unable to load monthly payroll" message={extractApiError(p.error)} onRetry={() => p.refetch()} />;
  }

  const isLocked = Boolean(p.summary?.is_locked);

  return (
    <div className="space-y-4 w-full">
      <PageHeader
        eyebrow="Money // Server Payroll Engine"
        title="Monthly Payroll"
        subtitle={`Period ${p.yearMonth} • ${p.holidaysCount} holidays loaded (${p.year})`}
        icon={Wallet}
        actions={
          <>
            <Button variant="secondary" size="sm" icon={<Download className="w-4 h-4" aria-hidden="true" />} label="Export CSV" isLoading={p.exportingFormat === 'csv'} onClick={() => p.handleExport('csv')} />
            <Button variant="secondary" size="sm" icon={<Download className="w-4 h-4" aria-hidden="true" />} label="Export XLSX" isLoading={p.exportingFormat === 'xlsx'} onClick={() => p.handleExport('xlsx')} />
            <Button variant="secondary" size="sm" icon={<Upload className="w-4 h-4" aria-hidden="true" />} label="Holidays CSV" onClick={() => p.setHolidayOpen(true)} />
            <Button variant="secondary" size="sm" icon={<Settings className="w-4 h-4" aria-hidden="true" />} label="Rules" onClick={() => p.setSettingsOpen(true)} />
            {isLocked ? (
              isSuperAdmin ? (
                <Button variant="destructive" size="sm" icon={<Unlock className="w-4 h-4" aria-hidden="true" />} label="Unlock" onClick={() => p.setUnlockOpen(true)} />
              ) : (
                <StatusBadge status="LOCKED" label="Locked" />
              )
            ) : (
              <Button variant="primary" size="sm" icon={<Lock className="w-4 h-4" aria-hidden="true" />} label="Lock Month" onClick={() => setConfirmLockOpen(true)} />
            )}
          </>
        }
      />

      {p.holidayAlert?.show_alert && (
        <Banner
          status="warning"
          title={`Missing ${p.holidayAlert.target_year} Holiday Calendar`}
          description={p.holidayAlert.message}
          endContent={<Button size="sm" variant="primary" label="Import CSV" onClick={() => p.setHolidayOpen(true)} />}
        />
      )}

      {isLocked && (
        <Banner
          status="info"
          title={`Payroll ${p.yearMonth} is LOCKED`}
          description={`Frozen at ${p.summary?.locked_at || ''}. Snapshots are read directly from immutable run lines.`}
        />
      )}

      <PayrollTotalsStrip summary={p.summary} />

      <FilterBar
        searchValue={p.search}
        onSearchChange={p.setSearch}
        searchPlaceholder="Search employee name or code..."
        searchLabel="Search payroll employees"
        hasActiveFilters={Boolean(p.search || p.stateFilter)}
        onReset={() => {
          p.setSearch('');
          p.setStateFilter('');
        }}
      >
        <div className="flex items-center gap-1.5">
          <IconButton variant="secondary" size="sm" label="Previous month" icon={<ChevronLeft className="w-4 h-4" />} onClick={p.prevMonth} />
          <span className="font-mono text-sm font-bold min-w-[90px] text-center">{p.yearMonth}</span>
          <IconButton variant="secondary" size="sm" label="Next month" icon={<ChevronRight className="w-4 h-4" />} onClick={p.nextMonth} />
        </div>
        <div className="w-full sm:w-48">
          <Selector label="State filter" isLabelHidden value={p.stateFilter} options={stateOptions} onChange={(v) => p.setStateFilter(v || '')} hasSearch width="100%" />
        </div>
        <StatusBadge status={isLocked ? 'LOCKED' : 'OPEN'} label={isLocked ? 'Locked' : 'Open'} />
      </FilterBar>

      <DataTable
        caption={`Monthly payroll register for ${p.yearMonth}`}
        columns={columns}
        rows={p.rows}
        rowKey={(r) => r.employee_id}
        emptyTitle="No employees matched payroll filter"
        emptyDescription="Switch month or clear employee filters."
      />

      <PayrollEmployeeDetailModal employee={p.drillEmployee} yearMonth={p.yearMonth} onClose={() => p.setDrillEmployee(null)} onDownloadPdf={p.handlePayslip} />
      <PayrollAdjustmentModal employee={p.adjustEmployee} yearMonth={p.yearMonth} onClose={() => p.setAdjustEmployee(null)} onSaved={p.refreshPayroll} />
      <PayrollSettingsModal isOpen={p.settingsOpen} settings={p.summary?.settings} onClose={() => p.setSettingsOpen(false)} onSaved={p.refreshPayroll} />
      <HolidayCsvModal isOpen={p.holidayOpen} onClose={() => p.setHolidayOpen(false)} onSaved={p.refreshPayroll} />
      <UnlockPeriodModal isOpen={p.unlockOpen} yearMonth={p.yearMonth} onClose={() => p.setUnlockOpen(false)} onConfirm={p.handleUnlock} />
      <ConfirmDialog
        isOpen={confirmLockOpen}
        onClose={() => setConfirmLockOpen(false)}
        onConfirm={() => {
          setConfirmLockOpen(false);
          p.handleLock();
        }}
        destructive={false}
        isLoading={p.locking}
        title={`Lock Payroll ${p.yearMonth}?`}
        message="Locking freezes immutable payroll snapshots and blocks edits unless unlocked by a Super Admin."
        confirmLabel="Lock Month"
      />
    </div>
  );
};

export default PayrollPage;
