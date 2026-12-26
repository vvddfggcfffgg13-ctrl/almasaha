import React from 'react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { MiniAudioPlayer } from './MiniAudioPlayer';

export function MainLayout({ children }: { children: React.ReactNode }) {
  const { currentEpisode } = useAudioPlayer();

  return (
    <div className={`min-h-screen flex flex-col bg-canvas text-ink ${currentEpisode ? 'pb-16' : ''}`}>
      <SiteHeader />
      {!isSupabaseConfigured && (
        <div className="bg-surface-subtle hairline-b">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-2">
            <span>
              وضع المعاينة الأولي: المحتوى المعروض حالياً تجريبي ويمكن حذفه عند ربط قاعدة بيانات Supabase عبر متغيرات البيئة.
            </span>
            <a
              href="/admin"
              className="text-accent hover:underline font-medium whitespace-nowrap"
            >
              تفاصيل الإعداد
            </a>
          </div>
        </div>
      )}
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <MiniAudioPlayer />
    </div>
  );
}
