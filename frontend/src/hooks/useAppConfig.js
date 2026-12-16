import { useQuery } from '@tanstack/react-query';
import { v1Api } from '../utils/api';

/**
 * Shared TanStack Query hook reading runtime server config (MAP_TILE_URL, retention, min_app_version).
 */
export function useAppConfig() {
  return useQuery({
    queryKey: ['appConfig'],
    queryFn: async () => {
      const res = await v1Api.get('/app/config');
      return res.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}
