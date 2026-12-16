import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AppConfigResponse } from '@crons/shared';
import { v1Api } from '../utils/api';

/**
 * Shared TanStack Query hook reading runtime server config (MAP_TILE_URL, retention, min_app_version).
 */
export function useAppConfig(): UseQueryResult<AppConfigResponse> {
  return useQuery<AppConfigResponse>({
    queryKey: ['appConfig'],
    queryFn: async (): Promise<AppConfigResponse> => {
      const res = await v1Api.get<AppConfigResponse>('/app/config');
      return res.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}
