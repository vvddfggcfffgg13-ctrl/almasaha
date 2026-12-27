import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import { DesktopSidebar, DesktopTopBar, MobileBottomNav, MobileTopBar } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { MiniAudioPlayer } from './MiniAudioPlayer';

export function MainLayout({ children }: { children: React.ReactNode }) {
  const { currentEpisode } = useAudioPlayer();
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin');

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <DesktopSidebar />
      <MobileTopBar />

      <div
        className={`min-h-screen flex flex-col lg:mr-64 ${
          currentEpisode ? 'pb-36 lg:pb-20' : 'pb-20 lg:pb-0'
        }`}
      >
        {!isAdminRoute && <DesktopTopBar />}
        {!isSupabaseConfigured && (
          <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 p-4 ios-card flex flex-wrap items-center justify-between gap-3 text-xs text-ink-secondary">
            <span>
              لم يتم ربط قاعدة بيانات Supabase بعد. أضف <code>VITE_SUPABASE_URL</code> و{' '}
              <code>VITE_SUPABASE_ANON_KEY</code> في متغيرات البيئة لقراءة البيانات الحقيقية.
            </span>
            <Link to="/admin" className="text-accent font-semibold hover:underline whitespace-nowrap">
              إرشادات الربط
            </Link>
          </div>
        )}

        <main className="flex-1">{children}</main>
        <SiteFooter />
      </div>

      <MiniAudioPlayer />
      <MobileBottomNav />
    </div>
  );
}
