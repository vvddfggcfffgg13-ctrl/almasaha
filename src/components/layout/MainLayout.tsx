import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageSquare } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { canAccessAdmin } from '../../lib/utils';
import { useAuth } from '../../contexts/AuthContext';
import { useAiStatus } from '../../contexts/AiStatusContext';
import { useSiteControl } from '../../contexts/SiteControlContext';
import {
  DesktopTopBar,
  MobileBottomNav,
  MobileTopBar,
  SiteNavigationDrawer,
} from './SiteHeader';
import { SiteFooter } from './SiteFooter';

const AskAlmasahaDrawer = React.lazy(() =>
  import('../ai/AskAlmasahaDrawer').then((m) => ({ default: m.AskAlmasahaDrawer }))
);

export function MainLayout({ children }: { children: React.ReactNode }) {
  const { user, role } = useAuth();
  const { askAlmasahaEnabled, loaded } = useAiStatus();
  const { showButton } = useSiteControl();
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin');
  const isAskPage = pathname === '/ask';
  const isStaff = Boolean(user && canAccessAdmin(role));
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);

  const canShowVisitorAssistant = loaded && askAlmasahaEnabled && showButton('ask') && !isAskPage;

  useEffect(() => {
    if ((!askAlmasahaEnabled || !showButton('ask')) && askOpen) {
      setAskOpen(false);
    }
  }, [askAlmasahaEnabled, showButton, askOpen]);

  // Pre-warm the AdminDashboard JS chunk only for verified staff accounts during idle time
  useEffect(() => {
    if (!isStaff || isAdminRoute) return;
    const prefetch = () => {
      void import('../../pages/AdminDashboard');
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(prefetch, { timeout: 2500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetch, 600);
    return () => window.clearTimeout(timer);
  }, [isStaff, isAdminRoute]);

  const bottomClearanceClass = 'pb-20 lg:pb-0';
  const askButtonBottomClass = 'bottom-20 lg:bottom-6';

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
            <MessageSquare className="w-4 h-4 text-accent shrink-0" />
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
