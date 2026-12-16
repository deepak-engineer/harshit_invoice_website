import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCurrentIstMonth, toIstDate } from '@crons/shared';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import {
  fetchAttendanceList,
  fetchAttendanceReviewQueue,
  deleteAttendanceRecord,
} from '../api/attendanceApi';

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function useAttendancePage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'review' ? 'review' : 'log';

  const [tab, setTab] = useState(initialTab);
  const [yearMonth, setYearMonth] = useState(() => getCurrentIstMonth());
  const [filterDate, setFilterDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [reviewRecord, setReviewRecord] = useState(null);
  const [overrideModal, setOverrideModal] = useState({ isOpen: false, initial: null });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'review' || t === 'log' || t === 'calendar') {
      setTab(t);
    }
  }, [searchParams]);

  const selectTab = (nextTab) => {
    setTab(nextTab);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const queueQuery = useQuery({
    queryKey: ['attendanceReviewQueue', yearMonth],
    queryFn: () => fetchAttendanceReviewQueue(yearMonth),
  });

  const listQuery = useQuery({
    queryKey: ['attendanceList', yearMonth, filterDate, statusFilter],
    queryFn: () => fetchAttendanceList({ month: yearMonth, date: filterDate, status: statusFilter }),
  });

  const employeesQuery = useQuery({
    queryKey: ['adminEmployeesDropdown'],
    queryFn: async () => {
      const res = await api.get('/admin/employees');
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 60_000,
  });

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = listQuery.data || [];
    if (!q) return list;
    return list.filter(
      (r) =>
        String(r.employee_name || '').toLowerCase().includes(q) ||
        String(r.emp_id || '').toLowerCase().includes(q) ||
        String(r.site_name || '').toLowerCase().includes(q),
    );
  }, [listQuery.data, search]);

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['attendanceReviewQueue'] });
    queryClient.invalidateQueries({ queryKey: ['attendanceList'] });
    queryClient.invalidateQueries({ queryKey: ['adminDashboardOverview'] });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAttendanceRecord(deleteTarget.id);
      toast.success('Attendance record deleted.');
      setDeleteTarget(null);
      refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Delete failed (month may be locked).');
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
    queue: queueQuery.data || [],
    records: filteredRecords,
    employees: employeesQuery.data || [],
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
