import { useQuery } from '@tanstack/react-query';
import { fetchDashboardOverview } from '../api/dashboardApi';
import { useTabVisible } from '../../../hooks/useTabVisible';

export function useDashboardOverview() {
  const isVisible = useTabVisible();

  return useQuery({
    queryKey: ['adminDashboardOverview'],
    queryFn: fetchDashboardOverview,
    refetchInterval: isVisible ? 60_000 : false,
    refetchIntervalInBackground: false,
  });
}
