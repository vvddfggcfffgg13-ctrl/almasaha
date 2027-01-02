import { Link } from 'react-router-dom';
import { useSiteSettings } from '../../contexts/SiteSettingsContext';

export function SiteFooter() {
  const { settings, contactEmail } = useSiteSettings();

  return (
    <footer className="mt-10 px-4 sm:px-6 lg:px-8 pb-8">
      <div className="max-w-7xl mx-auto pt-7 editorial-rule-subtle flex flex-col items-center text-center gap-3.5">
        {/* Brand mark & official contact email */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-ink hover:opacity-85 transition-opacity"
          >
            <img
              src="/almasaha-symbol-black.svg"
              alt="شعار مجلة المساحة"
              width={24}
              height={24}
              loading="lazy"
              decoding="async"
              className="w-6 h-6 shrink-0 dark:hidden"
            />
            <img
              src="/almasaha-symbol-ivory.svg"
              alt="شعار مجلة المساحة"
              width={24}
              height={24}
              loading="lazy"
              decoding="async"
              className="w-6 h-6 shrink-0 hidden dark:block"
            />
            <span>{settings.general.site_name || 'المساحة'}</span>
            <span className="text-[11px] font-medium tracking-[0.1em] text-ink-muted">
              {settings.general.site_name_en || 'ALMASAHA'}
            </span>
          </Link>

          <span className="hidden sm:inline text-ink-muted/40" aria-hidden="true">
            •
          </span>

          <a
            href={`mailto:${contactEmail}`}
            dir="ltr"
            className="text-xs font-medium text-accent hover:underline"
          >
            {contactEmail}
          </a>
        </div>

        {/* Minimal copyright & founder attribution */}
        <div className="space-y-1 text-xs text-ink-muted leading-relaxed">
          <p>© {new Date().getFullYear()} مجلة المساحة ALMASAHA. جميع الحقوق محفوظة.</p>
          <p className="text-ink-secondary">مصطفى ناظم محمد</p>
        </div>
      </div>
    </footer>
  );
}
