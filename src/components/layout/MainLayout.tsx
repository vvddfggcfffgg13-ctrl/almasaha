import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageSquare, Sparkles } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import { useAiStatus } from '../../contexts/AiStatusContext';
import { useSiteControl } from '../../contexts/SiteControlContext';
import {
  DesktopTopBar,
  MobileBottomNav,
  MobileTopBar,
  SiteNavigationDrawer,
} from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { classifyAudioUrl } from '../../lib/mediaMeta';

const AskAlmasahaDrawer = React.lazy(() =>
  import('../ai/AskAlmasahaDrawer').then((m) => ({ default: m.AskAlmasahaDrawer }))
);

export function MainLayout({ children }: { children: React.ReactNode }) {
  const { currentEpisode, isExternalOnly } = useAudioPlayer();
  const { askAlmasahaEnabled, showAiBadge, loaded } = useAiStatus();
  const { showButton } = useSiteControl();
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin');
  const isAskPage = pathname === '/ask';
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);

  const canShowVisitorAssistant = loaded && askAlmasahaEnabled && showButton('ask') && !isAskPage;

  useEffect(() => {
    if ((!askAlmasahaEnabled || !showButton('ask')) && askOpen) {
      setAskOpen(false);
    }
  }, [askAlmasahaEnabled, showButton, askOpen]);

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

  const askButtonBottomClass = hasOfficialEmbedDock
    ? activeKind === 'youtube'
      ? 'bottom-[245px] lg:bottom-[195px]'
      : 'bottom-[205px] lg:bottom-[170px]'
    : currentEpisode
    ? 'bottom-36 lg:bottom-24'
    : 'bottom-20 lg:bottom-6';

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

      {canShowVisitorAssistant && (
        <>
          <button
            type="button"
            onClick={() => setAskOpen(true)}
            aria-label="افتح اسأل المساحة"
            title="اسأل المساحة"
            className={`ios-tap fixed left-4 lg:left-6 ${askButtonBottomClass} z-30 h-11 px-4 rounded-full glass-strong hairline shadow-lg inline-flex items-center gap-2 text-xs font-bold text-ink hover:text-accent hover:border-accent/40 transition-all cursor-pointer`}
          >
            {showAiBadge ? (
              <Sparkles className="w-4 h-4 text-accent shrink-0" />
            ) : (
              <MessageSquare className="w-4 h-4 text-accent shrink-0" />
            )}
            <span className="hidden sm:inline">اسأل المساحة</span>
          </button>

          {askOpen && (
            <React.Suspense fallback={null}>
              <AskAlmasahaDrawer open={askOpen} onClose={() => setAskOpen(false)} />
            </React.Suspense>
          )}
        </>
      )}
    </div>
  );
}
