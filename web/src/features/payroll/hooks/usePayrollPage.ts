import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCurrentIstMonth, type PayrollSummaryEmployee } from '@crons/shared';
import toast from 'react-hot-toast';
import { extractApiError } from '../../../utils/api';
import {
  fetchPayrollSummary,
  fetchHolidaysForYear,
  lockPayrollPeriod,
  unlockPayrollPeriod,
  downloadPayrollWorkbook,
  downloadPayslipPdf,
} from '../api/payrollApi';

function shiftMonth(yearMonth: string, delta: number): string {
  const parts = yearMonth.split('-').map(Number);
  const y = parts[0] ?? new Date().getUTCFullYear();
  const m = parts[1] ?? 1;
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function usePayrollPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [yearMonth, setYearMonth] = useState<string>(() => getCurrentIstMonth());
  const [stateFilter, setStateFilter] = useState<string>('');
  const [search, setSearch] = useState<string>('');

  const [drillEmployee, setDrillEmployee] = useState<PayrollSummaryEmployee | null>(null);
  const [adjustEmployee, setAdjustEmployee] = useState<PayrollSummaryEmployee | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [holidayOpen, setHolidayOpen] = useState<boolean>(() => searchParams.get('holidays') === 'missing');
  const [unlockOpen, setUnlockOpen] = useState<boolean>(false);
  const [locking, setLocking] = useState<boolean>(false);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'xlsx' | null>(null);

  useEffect(() => {
    if (searchParams.get('holidays') === 'missing') {
      setHolidayOpen(true);
      searchParams.delete('holidays');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const year = Number(yearMonth.split('-')[0] || new Date().getUTCFullYear());
  const summaryQuery = useQuery({
    queryKey: ['payrollSummary', yearMonth, stateFilter],
    queryFn: () => fetchPayrollSummary(yearMonth, stateFilter),
  });

  const holidaysQuery = useQuery({
    queryKey: ['holidaysYear', year, stateFilter],
    queryFn: () => fetchHolidaysForYear(year, stateFilter),
  });

  const refreshPayroll = (): void => {
    queryClient.invalidateQueries({ queryKey: ['payrollSummary'] });
    queryClient.invalidateQueries({ queryKey: ['holidaysYear'] });
  };

  const rows = useMemo((): PayrollSummaryEmployee[] => {
    const list = summaryQuery.data?.employees || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        String(e.employee_name || '').toLowerCase().includes(q) ||
        String(e.emp_id || '').toLowerCase().includes(q),
    );
  }, [summaryQuery.data, search]);

  const handleLock = async (): Promise<void> => {
    setLocking(true);
    try {
      await lockPayrollPeriod(yearMonth);
      toast.success(`Payroll ${yearMonth} locked.`);
      refreshPayroll();
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to lock month'));
    } finally {
      setLocking(false);
    }
  };

  const handleUnlock = async (reason: string): Promise<void> => {
    try {
      await unlockPayrollPeriod(yearMonth, reason);
      toast.success(`Payroll ${yearMonth} unlocked.`);
      setUnlockOpen(false);
      refreshPayroll();
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to unlock month'));
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx'): Promise<void> => {
    setExportingFormat(format);
    try {
      await downloadPayrollWorkbook(yearMonth, format, stateFilter);
      toast.success(`Exported ${format.toUpperCase()} payroll report.`);
    } catch (err) {
      toast.error(extractApiError(err, 'Export failed'));
    } finally {
      setExportingFormat(null);
    }
  };

  const handlePayslip = async (emp: PayrollSummaryEmployee): Promise<void> => {
    try {
      await downloadPayslipPdf(emp.employee_id, emp.emp_id, yearMonth);
      toast.success(`Downloaded payslip for ${emp.employee_name}.`);
    } catch {
      toast.error('Failed to generate payslip PDF');
    }
  };

  return {
    yearMonth,
    year,
    prevMonth: () => setYearMonth((ym) => shiftMonth(ym, -1)),
    nextMonth: () => setYearMonth((ym) => shiftMonth(ym, 1)),
    stateFilter,
    setStateFilter,
    search,
    setSearch,
    rows,
    summary: summaryQuery.data,
    holidayAlert: holidaysQuery.data?.missing_next_year_alert || summaryQuery.data?.holiday_alert,
    holidaysCount: (holidaysQuery.data?.holidays || []).length,
    isLoading: summaryQuery.isLoading,
    isError: summaryQuery.isError,
    error: summaryQuery.error,
    refetch: summaryQuery.refetch,
    refreshPayroll,
    drillEmployee,
    setDrillEmployee,
    adjustEmployee,
    setAdjustEmployee,
    settingsOpen,
    setSettingsOpen,
    holidayOpen,
    setHolidayOpen,
    unlockOpen,
    setUnlockOpen,
    locking,
    handleLock,
    handleUnlock,
    exportingFormat,
    handleExport,
    handlePayslip,
  };
}
