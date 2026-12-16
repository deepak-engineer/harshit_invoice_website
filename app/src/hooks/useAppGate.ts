import { useQuery } from '@tanstack/react-query';
import type { AppConfigResponse } from '@crons/shared';
import { apiClient } from '../api/client';
import { APP_CONFIG, isVersionOutdated } from '../config/env';
import { readCache, writeCache } from '../storage/database';

const CACHE_KEY = 'app_config';

export function useAppGate() {
  const query = useQuery({
    queryKey: ['appConfig'],
    queryFn: async (): Promise<AppConfigResponse> => {
      try {
        const remote = await apiClient.getAppConfig();
        writeCache(CACHE_KEY, remote);
        return remote;
      } catch (err) {
        const cached = readCache<AppConfigResponse>(CACHE_KEY);
        if (cached) {
          return cached.data;
        }
        throw err;
      }
    },
    staleTime: 60_000,
    retry: 1,
  });

  const config = query.data ?? null;
  const requiresUpdate = config ? isVersionOutdated(APP_CONFIG.appVersion, config.min_app_version) : false;
  const isMaintenance = Boolean(config?.maintenance);

  return {
    config,
    isLoading: query.isLoading,
    requiresUpdate,
    isMaintenance,
    refetch: query.refetch,
  };
}
