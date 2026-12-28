import { Link } from 'react-router-dom';
import { useSiteSettings } from '../../contexts/SiteSettingsContext';
import { FOUNDER_FULL_NAME, FOUNDER_PROFILE_PATH, FOUNDER_ROLE } from '../../lib/seo';

export function SiteFooter() {
  const { settings } = useSiteSettings();
  const founderName =
    settings.general.founder === 'مصطفى ناظم'
      ? FOUNDER_FULL_NAME
      : settings.general.founder || FOUNDER_FULL_NAME;

  return (
    <footer className="mt-12 px-4 sm:px-6 lg:px-8 pb-8">
      <div className="max-w-6xl mx-auto pt-6 hairline-t flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-right text-xs text-ink-muted leading-relaxed">
        <p>{settings.general.copyright || '© 2026 مجلة المساحة | ALMASAHA — جميع الحقوق محفوظة.'}</p>
        <p>
          {FOUNDER_ROLE}:{' '}
          <Link
            to={FOUNDER_PROFILE_PATH}
            className="font-semibold text-ink hover:text-accent transition-colors"
          >
            {founderName}
          </Link>
        </p>
      </div>
    </footer>
  );
}
