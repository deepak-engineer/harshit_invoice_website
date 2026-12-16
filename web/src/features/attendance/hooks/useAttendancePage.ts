import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getCurrentIstMonth,
  toIstDate,
  type AttendanceRecord,
  type AttendanceStatusOverridePayload,
} from '@crons/shared';
import toast from 'react-hot-toast';
import api, { extractApiError } from '../../../utils/api';
import {
  fetchAttendanceList,
  fetchAttendanceReviewQueue,
  deleteAttendanceRecord,
} from '../api/attendanceApi';

export type AttendanceTab = 'log' | 'review' | 'calendar';

export interface DropdownEmployeeOption {
  id: number;
  name: string;
  emp_id: string;
}

function shiftMonth(ym: string, delta: number): string {
  const [rawY, rawM] = ym.split('-').map(Number);
  const y = rawY && !Number.isNaN(rawY) ? rawY : new Date().getUTCFullYear();
  const m = rawM && !Number.isNaN(rawM) ? rawM : 1;
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function useAttendancePage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab: AttendanceTab = searchParams.get('tab') === 'review' ? 'review' : 'log';

  const [tab, setTab] = useState<AttendanceTab>(initialTab);
  const [yearMonth, setYearMonth] = useState<string>(() => getCurrentIstMonth());
  const [filterDate, setFilterDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [reviewRecord, setReviewRecord] = useState<AttendanceRecord | null>(null);
  const [overrideModal, setOverrideModal] = useState<{
    isOpen: boolean;
    initial: Partial<AttendanceStatusOverridePayload> | null;
  }>({ isOpen: false, initial: null });
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'review' || t === 'log' || t === 'calendar') {
      setTab(t);
    }
  }, [searchParams]);

  const selectTab = (nextTab: AttendanceTab): void => {
    setTab(nextTab);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const queueQuery = useQuery<AttendanceRecord[]>({
    queryKey: ['attendanceReviewQueue', yearMonth],
    queryFn: () => fetchAttendanceReviewQueue(yearMonth),
  });

  const listQuery = useQuery<AttendanceRecord[]>({
    queryKey: ['attendanceList', yearMonth, filterDate, statusFilter],
    queryFn: () => fetchAttendanceList({ month: yearMonth, date: filterDate, status: statusFilter }),
  });

  const employeesQuery = useQuery<DropdownEmployeeOption[]>({
    queryKey: ['adminEmployeesDropdown'],
    queryFn: async () => {
      const res = await api.get<unknown>('/admin/employees');
      if (!Array.isArray(res.data)) return [];
      return res.data.filter(
        (item): item is DropdownEmployeeOption =>
          typeof item === 'object' &&
          item !== null &&
          typeof item.id === 'number' &&
          typeof item.name === 'string' &&
          typeof item.emp_id === 'string',
      );
    },
    staleTime: 60_000,
  });

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = listQuery.data ?? [];
    if (!q) return list;
    return list.filter(
      (r) =>
        String(r.employee_name || '').toLowerCase().includes(q) ||
        String(r.emp_id || '').toLowerCase().includes(q) ||
        String(r.site_name || '').toLowerCase().includes(q),
    );
  }, [listQuery.data, search]);

  const refreshAll = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['attendanceReviewQueue'] });
    void queryClient.invalidateQueries({ queryKey: ['attendanceList'] });
    void queryClient.invalidateQueries({ queryKey: ['adminDashboardOverview'] });
  };

  const confirmDelete = async (): Promise<void> => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAttendanceRecord(deleteTarget.id);
      toast.success('Attendance record deleted.');
      setDeleteTarget(null);
      refreshAll();
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Delete failed (month may be locked).'));
    } finally {
      setDeleting(false);
    }
  };

  return {
    tab,
    selectTab,
    yearMonth,
    prevMonth: () => setYearMonth((ym) => shiftMonth(ym, -1)),
    nextMonth: () => setYearMonth((ym) => shiftMonth(ym, 1)),
    filterDate,
    setFilterDate,
    statusFilter,
    setStatusFilter,
    search,
    setSearch,
    todayIst: toIstDate(new Date()),
    queue: queueQuery.data ?? [],
    records: filteredRecords,
    employees: employeesQuery.data ?? [],
    isLoading: queueQuery.isLoading || listQuery.isLoading,
    isError: queueQuery.isError || listQuery.isError,
    error: queueQuery.error || listQuery.error,
    refetch: refreshAll,
    reviewRecord,
    setReviewRecord,
    overrideModal,
    setOverrideModal,
    deleteTarget,
    setDeleteTarget,
    deleting,
    confirmDelete,
  };
}
