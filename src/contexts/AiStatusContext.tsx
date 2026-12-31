import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fetchPublicAiStatus } from '../services/aiService';

const FOCUS_REFRESH_THROTTLE_MS = 30_000;

interface AiStatusContextValue {
  /** Controls ONLY «اسأل المساحة» visibility/access for public visitors. Never affects Smart Editor. */
  askAlmasahaEnabled: boolean;
  /** Display-only flag controlling the AI star/badge icon and label. Never disables assistants. */
  showAiBadge: boolean;
  /** True once the server status check completes (prevents flash of hidden controls). */
  loaded: boolean;
  refreshStatus: () => Promise<void>;
  applyLocalStatus: (next: { askAlmasahaEnabled?: boolean; showAiBadge?: boolean }) => void;
}

const AiStatusContext = createContext<AiStatusContextValue>({
  askAlmasahaEnabled: false,
  showAiBadge: false,
  loaded: false,
  refreshStatus: async () => {},
  applyLocalStatus: () => {},
});

export function AiStatusProvider({ children }: { children: React.ReactNode }) {
  const [askAlmasahaEnabled, setAskAlmasahaEnabled] = useState(false);
  const [showAiBadge] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const lastFetchedAtRef = useRef<number>(0);

  const refreshStatus = useCallback(async () => {
    if (inFlightRef.current) return inFlightRef.current;
    const task = (async () => {
      try {
        const data = await fetchPublicAiStatus();
        setAskAlmasahaEnabled(data.askAlmasahaEnabled);
        lastFetchedAtRef.current = Date.now();
      } catch {
        // Fail closed for public visitor assistant if status endpoint is unreachable
        setAskAlmasahaEnabled(false);
        lastFetchedAtRef.current = Date.now();
      } finally {
        setLoaded(true);
        inFlightRef.current = null;
      }
    })();
    inFlightRef.current = task;
    return task;
  }, []);

  const applyLocalStatus = useCallback(
    (next: { askAlmasahaEnabled?: boolean; showAiBadge?: boolean }) => {
      if (typeof next.askAlmasahaEnabled === 'boolean') {
        setAskAlmasahaEnabled(next.askAlmasahaEnabled);
      }
      setLoaded(true);
    },
    []
  );

  useEffect(() => {
    void refreshStatus();

    const maybeRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastFetchedAtRef.current < FOCUS_REFRESH_THROTTLE_MS) return;
      void refreshStatus();
    };

    window.addEventListener('focus', maybeRefresh);
    document.addEventListener('visibilitychange', maybeRefresh);
    return () => {
      window.removeEventListener('focus', maybeRefresh);
      document.removeEventListener('visibilitychange', maybeRefresh);
    };
  }, [refreshStatus]);

  return (
    <AiStatusContext.Provider
      value={{
        askAlmasahaEnabled,
        showAiBadge,
        loaded,
        refreshStatus,
        applyLocalStatus,
      }}
    >
      {children}
    </AiStatusContext.Provider>
  );
}

export function useAiStatus() {
  return useContext(AiStatusContext);
}
