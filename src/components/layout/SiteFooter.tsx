import { Link } from 'react-router-dom';
import { ExternalLink, Mail } from 'lucide-react';
import { useSiteSettings } from '../../contexts/SiteSettingsContext';
import { sanitizeUrl } from '../../lib/utils';
import { FOUNDER_FULL_NAME, FOUNDER_PROFILE_PATH, FOUNDER_ROLE } from '../../lib/seo';
import { ThemeSelector } from '../ui/ThemeSelector';

const SOCIAL_ITEMS: Array<{ key: 'x' | 'instagram' | 'youtube' | 'telegram' | 'facebook'; label: string }> = [
  { key: 'x', label: 'X' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'telegram', label: 'Telegram' },
  { key: 'facebook', label: 'Facebook' },
];

export function SiteFooter() {
  const { settings, contactEmail } = useSiteSettings();

  const activeSocials = SOCIAL_ITEMS.map((item) => {
    const safe = sanitizeUrl(settings.social[item.key]);
    return safe ? { ...item, url: safe } : null;
  }).filter(Boolean) as Array<{ key: string; label: string; url: string }>;

  return (
    <footer className="mt-16 px-4 sm:px-6 lg:px-8 pb-8">
      <div className="max-w-6xl mx-auto ios-card-lg p-7 sm:p-10 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 hairline-b">
          <div className="md:col-span-4 space-y-3">
            <Link to="/" className="inline-flex items-center gap-2.5 text-2xl font-bold text-ink">
              <img
                src="/almasaha-symbol-black.svg"
                alt="شعار مجلة المساحة"
                width={28}
                height={28}
                className="w-7 h-7 shrink-0 dark:hidden"
              />
              <img
                src="/almasaha-symbol-ivory.svg"
                alt="شعار مجلة المساحة"
                width={28}
                height={28}
                className="w-7 h-7 shrink-0 hidden dark:block"
              />
              <span>{settings.general.site_name}</span>
            </Link>
            <p className="text-sm text-ink-muted leading-relaxed max-w-sm">
              {settings.general.tagline} — {settings.general.identity}
            </p>
            <a
              href={`mailto:${contactEmail}`}
              dir="ltr"
              className="inline-flex items-center gap-2 text-xs font-semibold text-accent hover:underline"
            >
              <span>{contactEmail}</span>
              <Mail className="w-3.5 h-3.5 shrink-0" />
            </a>
            {activeSocials.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {activeSocials.map((s) => (
                  <a
                    key={s.key}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-surface-subtle text-[11px] font-medium text-ink-secondary hover:text-accent"
                  >
                    <span>{s.label}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="md:col-span-2 space-y-2.5">
            <h3 className="text-xs font-semibold text-ink-muted">استكشف</h3>
            <ul className="space-y-2 text-sm text-ink-secondary">
              <li><Link to="/categories" className="hover:text-accent transition-colors">الأقسام</Link></li>
              <li><Link to="/poetry" className="hover:text-accent transition-colors">الشعر الفصيح</Link></li>
              <li><Link to="/iraqi-poetry" className="hover:text-accent transition-colors">الشعر الشعبي العراقي</Link></li>
              <li><Link to="/submit-poem" className="hover:text-accent transition-colors">قدّم قصيدتك</Link></li>
              <li><Link to="/podcasts" className="hover:text-accent transition-colors">البودكاست</Link></li>
              <li><Link to="/videos" className="hover:text-accent transition-colors">المرئيات</Link></li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <h3 className="text-xs font-semibold text-ink-muted">المجلة والتواصل</h3>
            <ul className="space-y-2 text-sm text-ink-secondary">
              <li><Link to="/about" className="hover:text-accent transition-colors">من نحن</Link></li>
              <li><Link to={FOUNDER_PROFILE_PATH} className="hover:text-accent transition-colors">المؤسس والمدير</Link></li>
              <li><Link to="/editorial-board" className="hover:text-accent transition-colors">هيئة التحرير</Link></li>
              <li><Link to="/authors" className="hover:text-accent transition-colors">الكتّاب</Link></li>
              <li><Link to="/join" className="hover:text-accent transition-colors">انضم إلى المساحة</Link></li>
              <li><Link to="/contact" className="hover:text-accent transition-colors">اتصل بنا</Link></li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold text-ink-muted">السياسات والمظهر</h3>
            <ul className="space-y-2 text-sm text-ink-secondary mb-4">
              <li><Link to="/editorial-policy" className="hover:text-accent transition-colors">سياسة النشر</Link></li>
              <li><Link to="/privacy" className="hover:text-accent transition-colors">سياسة الخصوصية</Link></li>
              <li><Link to="/terms" className="hover:text-accent transition-colors">شروط الاستخدام</Link></li>
            </ul>
            <ThemeSelector variant="inline" />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ink-muted">
          <p>{settings.general.copyright}</p>
          <p>
            {FOUNDER_ROLE}:{' '}
            <Link to={FOUNDER_PROFILE_PATH} className="font-semibold text-ink hover:text-accent transition-colors">
              {settings.general.founder === 'مصطفى ناظم'
                ? FOUNDER_FULL_NAME
                : settings.general.founder || FOUNDER_FULL_NAME}
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
