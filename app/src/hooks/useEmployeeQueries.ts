import { useQuery } from '@tanstack/react-query';
import {
  getCurrentIstMonth,
  toIstDate,
  type AttendanceRecord,
  type EmployeeProfile,
  type Expense,
  type SalaryReportResponse,
} from '@crons/shared';
import { apiClient } from '../api/client';
import { readCache, writeCache } from '../storage/database';

async function withOfflineFallback<T>(cacheKey: string, fetcher: () => Promise<T>): Promise<{
  payload: T;
  fromCache: boolean;
  cachedAt: string | null;
}> {
  try {
    const fresh = await fetcher();
    writeCache(cacheKey, fresh);
    return { payload: fresh, fromCache: false, cachedAt: null };
  } catch (err) {
    const cached = readCache<T>(cacheKey);
    if (cached) {
      return { payload: cached.data, fromCache: true, cachedAt: cached.updatedAt };
    }
    throw err;
  }
}

export function useMyProfile() {
  return useQuery({
    queryKey: ['meProfile'],
    queryFn: () => withOfflineFallback<EmployeeProfile>('me_profile', () => apiClient.getMyProfile()),
    staleTime: 60_000,
  });
}

export function useMyAttendance() {
  return useQuery({
    queryKey: ['meAttendance'],
    queryFn: async () => {
      const res = await withOfflineFallback<AttendanceRecord[]>('me_attendance', async () => {
        const list = await apiClient.listMyAttendance({ per_page: 25 });
        return list.data;
      });
      const todayIst = toIstDate(new Date());
      const openRecord = res.payload.find((r) => r.status === 'OPEN') ?? null;
      const todayRecord = res.payload.find((r) => r.attendance_date === todayIst) ?? null;
      return {
        records: res.payload,
        openRecord,
        todayRecord,
        fromCache: res.fromCache,
        cachedAt: res.cachedAt,
      };
    },
    staleTime: 30_000,
  });
}

export function useMySalary(month = getCurrentIstMonth()) {
  return useQuery({
    queryKey: ['meSalary', month],
    queryFn: () =>
      withOfflineFallback<SalaryReportResponse>(`me_salary_${month}`, () =>
        apiClient.getMySalary({ month })
      ),
    staleTime: 60_000,
  });
}

export function useMyExpenses() {
  return useQuery({
    queryKey: ['meExpenses'],
    queryFn: () =>
      withOfflineFallback<Expense[]>('me_expenses', async () => {
        const list = await apiClient.listMyExpenses({ per_page: 50 });
        return list.data;
      }),
    staleTime: 30_000,
  });
}
