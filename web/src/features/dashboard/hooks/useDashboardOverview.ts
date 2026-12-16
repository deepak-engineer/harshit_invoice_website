import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { DashboardOverviewResponse } from '@crons/shared';
import { fetchDashboardOverview } from '../api/dashboardApi';
import { useTabVisible } from '../../../hooks/useTabVisible';

export function useDashboardOverview(): UseQueryResult<DashboardOverviewResponse> {
  const isVisible = useTabVisible();

  return useQuery<DashboardOverviewResponse>({
    queryKey: ['adminDashboardOverview'],
    queryFn: fetchDashboardOverview,
    refetchInterval: isVisible ? 60_000 : false,
    refetchIntervalInBackground: false,
  });
}
