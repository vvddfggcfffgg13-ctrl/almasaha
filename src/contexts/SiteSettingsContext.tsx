import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_SITE_SETTINGS,
  fetchSiteSettings,
  OFFICIAL_CONTACT_EMAIL,
  peekSiteSettings,
} from '../services/contentService';
import type { SiteSettingsMap } from '../types/database';

interface SiteSettingsContextValue {
  settings: SiteSettingsMap;
  contactEmail: string;
  loading: boolean;
  refreshSettings: (forceRefresh?: boolean) => Promise<void>;
}

const SiteSettingsContext = createContext<SiteSettingsContextValue>({
  settings: DEFAULT_SITE_SETTINGS,
  contactEmail: OFFICIAL_CONTACT_EMAIL,
  loading: false,
  refreshSettings: async () => {},
});

export function SiteSettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<SiteSettingsMap>(
    () => peekSiteSettings() ?? DEFAULT_SITE_SETTINGS
  );
  const [loading, setLoading] = useState<boolean>(() => !peekSiteSettings());

  const refreshSettings = useCallback(async (forceRefresh = false) => {
    if (!peekSiteSettings() || forceRefresh) {
      setLoading((prev) => prev || !peekSiteSettings());
    }
    try {
      const data = await fetchSiteSettings({ forceRefresh });
      setSettings(data);
    } catch {
      // Keep clean default/cached identity & official email if site_settings isn't readable yet
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSettings(false);
  }, [refreshSettings]);

  const contactEmail = settings.general.contact_email?.trim() || OFFICIAL_CONTACT_EMAIL;

  return (
    <SiteSettingsContext.Provider value={{ settings, contactEmail, loading, refreshSettings }}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export function useSiteSettings() {
  return useContext(SiteSettingsContext);
}
