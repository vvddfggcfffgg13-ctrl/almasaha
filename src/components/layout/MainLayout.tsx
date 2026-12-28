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
import { MiniAudioPlayer } from './MiniAudioPlayer';
import { ExpandedAudioPlayer } from './ExpandedAudioPlayer';

export function MainLayout({ children }: { children: React.ReactNode }) {
  const { currentEpisode, isSoundCloud, soundCloudError } = useAudioPlayer();
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin');
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);

  if (isAdminRoute) {
    return (
      <div className="min-h-screen bg-canvas text-ink">
        <main className="min-h-screen">{children}</main>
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

      <div
        className={`flex-1 flex flex-col ${
          currentEpisode
            ? isSoundCloud && !soundCloudError
              ? 'pb-80 lg:pb-64'
              : 'pb-36 lg:pb-20'
            : 'pb-20 lg:pb-0'
        }`}
      >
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

      <MiniAudioPlayer />
      <ExpandedAudioPlayer />
      <MobileBottomNav />
    </div>
  );
}
