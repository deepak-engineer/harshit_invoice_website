import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCurrentIstMonth } from '@crons/shared';
import toast from 'react-hot-toast';
import {
  fetchPayrollSummary,
  fetchHolidaysForYear,
  lockPayrollPeriod,
  unlockPayrollPeriod,
  downloadPayrollWorkbook,
  downloadPayslipPdf,
} from '../api/payrollApi';

function shiftMonth(yearMonth, delta) {
  const [y, m] = yearMonth.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function usePayrollPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [yearMonth, setYearMonth] = useState(() => getCurrentIstMonth());
  const [stateFilter, setStateFilter] = useState('');
  const [search, setSearch] = useState('');

  const [drillEmployee, setDrillEmployee] = useState(null);
  const [adjustEmployee, setAdjustEmployee] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [holidayOpen, setHolidayOpen] = useState(() => searchParams.get('holidays') === 'missing');
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [locking, setLocking] = useState(false);
  const [exportingFormat, setExportingFormat] = useState(null);

  useEffect(() => {
    if (searchParams.get('holidays') === 'missing') {
      setHolidayOpen(true);
      searchParams.delete('holidays');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const year = Number(yearMonth.split('-')[0]);
  const summaryQuery = useQuery({
    queryKey: ['payrollSummary', yearMonth, stateFilter],
    queryFn: () => fetchPayrollSummary(yearMonth, stateFilter),
  });

  const holidaysQuery = useQuery({
    queryKey: ['holidaysYear', year, stateFilter],
    queryFn: () => fetchHolidaysForYear(year, stateFilter),
  });

  const refreshPayroll = () => {
    queryClient.invalidateQueries({ queryKey: ['payrollSummary'] });
    queryClient.invalidateQueries({ queryKey: ['holidaysYear'] });
  };

  const rows = useMemo(() => {
    const list = summaryQuery.data?.employees || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        String(e.employee_name || '').toLowerCase().includes(q) ||
        String(e.emp_id || '').toLowerCase().includes(q),
    );
  }, [summaryQuery.data, search]);

  const handleLock = async () => {
    setLocking(true);
    try {
      await lockPayrollPeriod(yearMonth);
      toast.success(`Payroll ${yearMonth} locked.`);
      refreshPayroll();
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Failed to lock month');
    } finally {
      setLocking(false);
    }
  };

  const handleUnlock = async (reason) => {
    try {
      await unlockPayrollPeriod(yearMonth, reason);
      toast.success(`Payroll ${yearMonth} unlocked.`);
      setUnlockOpen(false);
      refreshPayroll();
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Failed to unlock month');
    }
  };

  const handleExport = async (format) => {
    setExportingFormat(format);
    try {
      await downloadPayrollWorkbook(yearMonth, format, stateFilter);
      toast.success(`Exported ${format.toUpperCase()} payroll report.`);
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Export failed');
    } finally {
      setExportingFormat(null);
    }
  };

  const handlePayslip = async (emp) => {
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
