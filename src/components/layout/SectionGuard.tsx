import React from 'react';
import { Link } from 'react-router-dom';
import { EyeOff, Shield } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSiteControl } from '../../contexts/SiteControlContext';
import type { SiteControlId } from '../../lib/siteControl';

interface SectionGuardProps {
  controlId: SiteControlId;
  sectionName: string;
  children: React.ReactNode;
}

/**
 * Protects a section route when disabled in Site Control.
 *  - Visitors/non-founders are strictly blocked from direct URL access.
 *  - Founder always keeps full access to view and manage hidden sections.
 */
export function SectionGuard({ controlId, sectionName, children }: SectionGuardProps) {
  const { sectionEnabled, loaded } = useSiteControl();
  const { user, role } = useAuth();
  const isFounder = Boolean(user && role === 'founder');

  if (!loaded || sectionEnabled(controlId)) {
    return <>{children}</>;
  }

  if (isFounder) {
    return (
      <div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className="px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
            <span className="inline-flex items-center gap-2 font-medium">
              <Shield className="w-4 h-4 shrink-0" />
              <span>
                قسم «{sectionName}» مخفي حالياً عن الزوار — أنت تشاهده بصلاحية المؤسس الأعلى فقط.
              </span>
            </span>
            <Link
              to="/admin?tab=site-control"
              className="font-semibold underline underline-offset-4 hover:opacity-80"
            >
              إدارة الظهور
            </Link>
          </div>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-5 animate-soft-enter">
      <div className="w-14 h-14 mx-auto rounded-2xl bg-surface-subtle hairline flex items-center justify-center text-ink-muted">
        <EyeOff className="w-6 h-6" />
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-ink">هذا القسم غير متاح حالياً</h1>
        <p className="text-sm text-ink-muted leading-relaxed">
          تم إيقاف الوصول إلى قسم «{sectionName}» مؤقتاً من إدارة مجلة المساحة.
        </p>
      </div>
      <Link
        to="/"
        className="ios-tap inline-flex items-center justify-center h-10 px-6 rounded-full bg-accent text-white text-sm font-semibold"
      >
        العودة إلى الصفحة الرئيسية
      </Link>
    </div>
  );
}
