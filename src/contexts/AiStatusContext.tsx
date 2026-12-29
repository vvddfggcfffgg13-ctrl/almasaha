import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchPublicAiStatus } from '../services/aiService';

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
  showAiBadge: true,
  loaded: false,
  refreshStatus: async () => {},
  applyLocalStatus: () => {},
});

export function AiStatusProvider({ children }: { children: React.ReactNode }) {
  const [askAlmasahaEnabled, setAskAlmasahaEnabled] = useState(false);
  const [showAiBadge, setShowAiBadge] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const refreshStatus = useCallback(async () => {
    try {
      const data = await fetchPublicAiStatus();
      setAskAlmasahaEnabled(data.askAlmasahaEnabled);
      setShowAiBadge(data.showAiBadge);
    } catch {
      // Fail closed for public visitor assistant if status endpoint is unreachable
      setAskAlmasahaEnabled(false);
    } finally {
      setLoaded(true);
    }
  }, []);

  const applyLocalStatus = useCallback(
    (next: { askAlmasahaEnabled?: boolean; showAiBadge?: boolean }) => {
      if (typeof next.askAlmasahaEnabled === 'boolean') {
        setAskAlmasahaEnabled(next.askAlmasahaEnabled);
      }
      if (typeof next.showAiBadge === 'boolean') {
        setShowAiBadge(next.showAiBadge);
      }
      setLoaded(true);
    },
    []
  );

  useEffect(() => {
    void refreshStatus();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshStatus();
      }
    };
    const onFocus = () => {
      void refreshStatus();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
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
