import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import {
  DesktopTopBar,
  MobileBottomNav,
  MobileTopBar,
  SiteNavigationDrawer,
} from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { classifyAudioUrl } from '../../lib/mediaMeta';

export function MainLayout({ children }: { children: React.ReactNode }) {
  const { currentEpisode, isExternalOnly } = useAudioPlayer();
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin');
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);

  const hasOfficialEmbedDock =
    Boolean(currentEpisode) && isExternalOnly && currentEpisode?.allow_official_embed !== false;
  const activeKind = classifyAudioUrl(currentEpisode?.audio_url);
  const bottomClearanceClass = hasOfficialEmbedDock
    ? activeKind === 'youtube'
      ? 'pb-[280px] sm:pb-[210px] lg:pb-[195px]'
      : 'pb-[220px] sm:pb-[195px] lg:pb-[175px]'
    : currentEpisode
    ? 'pb-36 lg:pb-24'
    : 'pb-20 lg:pb-0';

  if (isAdminRoute) {
    return (
      <div className="min-h-screen bg-canvas text-ink">
        <main className={`min-h-screen ${currentEpisode ? 'pb-28' : ''}`}>{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <DesktopTopBar
        menuOpen={navDrawerOpen}
        onOpenMenu={() => setNavDrawerOpen(true)}
      />
      <MobileTopBar
        menuOpen={navDrawerOpen}
        onOpenMenu={() => setNavDrawerOpen(true)}
      />
      <SiteNavigationDrawer
        open={navDrawerOpen}
        onClose={() => setNavDrawerOpen(false)}
      />

      <div className={`flex-1 flex flex-col ${bottomClearanceClass}`}>
        {!isSupabaseConfigured && (
          <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 mt-4">
            <div className="p-4 ios-card flex flex-wrap items-center justify-between gap-3 text-xs text-ink-secondary">
              <span>
                لم يتم ربط قاعدة بيانات Supabase بعد. أضف <code>VITE_SUPABASE_URL</code> و{' '}
                <code>VITE_SUPABASE_ANON_KEY</code> في متغيرات البيئة لقراءة البيانات الحقيقية.
              </span>
              <Link to="/admin" className="text-accent font-semibold hover:underline whitespace-nowrap">
                إرشادات الربط
              </Link>
            </div>
          </div>
        )}

        <main className="flex-1">{children}</main>
        <SiteFooter />
      </div>

      <MobileBottomNav />
    </div>
  );
}
