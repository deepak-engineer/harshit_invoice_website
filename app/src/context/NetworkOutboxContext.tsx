import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useQueryClient } from '@tanstack/react-query';
import { countPendingOutboxItems } from '../storage/database';
import { flushOutbox, type FlushResult } from '../services/outboxSync';

interface NetworkOutboxState {
  isOffline: boolean;
  pendingCount: number;
  isSyncing: boolean;
  lastResult: FlushResult | null;
  refreshPendingCount: () => void;
  syncNow: () => Promise<FlushResult>;
}

const NetworkOutboxContext = createContext<NetworkOutboxState | null>(null);

export const NetworkOutboxProvider: React.FC<{
  isAuthenticated: boolean;
  children: React.ReactNode;
}> = ({ isAuthenticated, children }) => {
  const queryClient = useQueryClient();
  const [isOffline, setIsOffline] = useState(false);
  const [pendingCount, setPendingCount] = useState(() => countPendingOutboxItems());
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<FlushResult | null>(null);

  const refreshPendingCount = useCallback(() => {
    setPendingCount(countPendingOutboxItems());
  }, []);

  const syncNow = useCallback(async (): Promise<FlushResult> => {
    setIsSyncing(true);
    try {
      const result = await flushOutbox();
      setLastResult(result);
      refreshPendingCount();
      if (result.synced > 0) {
        queryClient.invalidateQueries();
      }
      return result;
    } finally {
      setIsSyncing(false);
    }
  }, [queryClient, refreshPendingCount]);

  useEffect(() => {
    const unsubscribeNet = NetInfo.addEventListener((state) => {
      const offlineNow = state.isConnected === false;
      setIsOffline(offlineNow);
      if (!offlineNow && isAuthenticated) {
        syncNow().catch(() => {});
      }
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isAuthenticated) {
        syncNow().catch(() => {});
      }
    });

    return () => {
      unsubscribeNet();
      appStateSub.remove();
    };
  }, [isAuthenticated, syncNow]);

  useEffect(() => {
    refreshPendingCount();
    if (isAuthenticated && !isOffline) {
      syncNow().catch(() => {});
    }
  }, [isAuthenticated, isOffline, refreshPendingCount, syncNow]);

  return (
    <NetworkOutboxContext.Provider
      value={{
        isOffline,
        pendingCount,
        isSyncing,
        lastResult,
        refreshPendingCount,
        syncNow,
      }}
    >
      {children}
    </NetworkOutboxContext.Provider>
  );
};

export function useNetworkOutbox(): NetworkOutboxState {
  const ctx = useContext(NetworkOutboxContext);
  if (!ctx) {
    throw new Error('useNetworkOutbox must be used inside NetworkOutboxProvider');
  }
  return ctx;
}
