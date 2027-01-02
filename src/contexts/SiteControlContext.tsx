import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createDefaultSiteControlConfig,
  isButtonVisible,
  isSectionEnabled,
  normalizeSiteControlConfig,
  type SiteControlConfig,
  type SiteControlId,
} from '../lib/siteControl';
import { fetchSiteControlConfig, saveSiteControlConfig } from '../services/siteControlService';

const CACHE_KEY = 'almasaha-site-control-v1';

function readCached(): SiteControlConfig | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return normalizeSiteControlConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeCached(config: SiteControlConfig) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

interface SiteControlContextValue {
  config: SiteControlConfig;
  previewConfig: SiteControlConfig | null;
  effectiveConfig: SiteControlConfig;
  loaded: boolean;
  refresh: () => Promise<void>;
  save: (next: SiteControlConfig) => Promise<SiteControlConfig>;
  setPreviewConfig: (next: SiteControlConfig | null) => void;
  showButton: (id: SiteControlId) => boolean;
  sectionEnabled: (id: SiteControlId) => boolean;
}

const SiteControlContext = createContext<SiteControlContextValue>({
  config: createDefaultSiteControlConfig(),
  previewConfig: null,
  effectiveConfig: createDefaultSiteControlConfig(),
  loaded: false,
  refresh: async () => {},
  save: async (n) => n,
  setPreviewConfig: () => {},
  showButton: () => true,
  sectionEnabled: () => true,
});

export function SiteControlProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<SiteControlConfig>(
    () => readCached() ?? createDefaultSiteControlConfig()
  );
  const [previewConfig, setPreviewConfig] = useState<SiteControlConfig | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const remote = await fetchSiteControlConfig();
      const normalized = normalizeSiteControlConfig(remote);
      setConfig(normalized);
      writeCached(normalized);
    } catch {
      // Keep default/cached state silently if API unreachable
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const save = useCallback(async (next: SiteControlConfig): Promise<SiteControlConfig> => {
    const saved = await saveSiteControlConfig(next);
    const normalized = normalizeSiteControlConfig(saved);
    setConfig(normalized);
    setPreviewConfig(null);
    writeCached(normalized);
    return normalized;
  }, []);

  const effectiveConfig = previewConfig ?? config;

  const showButton = useCallback(
    (id: SiteControlId) => isButtonVisible(effectiveConfig, id),
    [effectiveConfig]
  );

  const sectionEnabled = useCallback(
    (id: SiteControlId) => isSectionEnabled(effectiveConfig, id),
    [effectiveConfig]
  );

  return (
    <SiteControlContext.Provider
      value={{
        config,
        previewConfig,
        effectiveConfig,
        loaded,
        refresh,
        save,
        setPreviewConfig,
        showButton,
        sectionEnabled,
      }}
    >
      {children}
    </SiteControlContext.Provider>
  );
}

export function useSiteControl() {
  return useContext(SiteControlContext);
}
