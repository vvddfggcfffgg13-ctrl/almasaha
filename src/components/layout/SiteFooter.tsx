import { Link } from 'react-router-dom';
import { useSiteSettings } from '../../contexts/SiteSettingsContext';
import { FOUNDER_FULL_NAME, FOUNDER_PROFILE_PATH } from '../../lib/seo';

export function SiteFooter() {
  const { settings, contactEmail } = useSiteSettings();
  const founderName =
    settings.general.founder === 'مصطفى ناظم'
      ? FOUNDER_FULL_NAME
      : settings.general.founder || FOUNDER_FULL_NAME;

  return (
    <footer className="mt-16 px-4 sm:px-6 lg:px-8 pb-10">
      <div className="max-w-7xl mx-auto pt-10 editorial-rule-subtle">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-10 pb-10 hairline-b">
          {/* Brand Colophon */}
          <div className="md:col-span-5 space-y-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-ink"
            >
              <img
                src="/almasaha-symbol-black.svg"
                alt="شعار مجلة المساحة"
                width={28}
                height={28}
                loading="lazy"
                decoding="async"
                className="w-7 h-7 shrink-0 dark:hidden"
              />
              <img
                src="/almasaha-symbol-ivory.svg"
                alt="شعار مجلة المساحة"
                width={28}
                height={28}
                loading="lazy"
                decoding="async"
                className="w-7 h-7 shrink-0 hidden dark:block"
              />
              <span>{settings.general.site_name || 'المساحة'}</span>
              <span className="text-[11px] font-medium tracking-[0.1em] text-ink-muted">
                {settings.general.site_name_en || 'ALMASAHA'}
              </span>
            </Link>
            <p className="text-sm text-ink-secondary leading-[1.85] max-w-sm">
              {settings.general.tagline ||
                'مجلة ثقافية فكرية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.'}
            </p>
            <a
              href={`mailto:${contactEmail}`}
              dir="ltr"
              className="inline-block text-xs font-medium text-accent hover:underline"
            >
              {contactEmail}
            </a>
          </div>

          {/* Link Columns */}
          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-6 text-sm">
            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-ink">استكشف</h2>
              <ul className="space-y-2 text-xs text-ink-secondary">
                <li><Link to="/categories" className="hover:text-accent transition-colors">الأقسام</Link></li>
                <li><Link to="/poetry" className="hover:text-accent transition-colors">الشعر الفصيح</Link></li>
                <li><Link to="/iraqi-poetry" className="hover:text-accent transition-colors">الشعر الشعبي العراقي</Link></li>
                <li><Link to="/authors" className="hover:text-accent transition-colors">الكتّاب والشعراء</Link></li>
                <li><Link to="/search" className="hover:text-accent transition-colors">البحث في الأرشيف</Link></li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-ink">الوسائط والمشاركة</h2>
              <ul className="space-y-2 text-xs text-ink-secondary">
                <li><Link to="/audio" className="hover:text-accent transition-colors">الأغاني والشعر الصوتي</Link></li>
                <li><Link to="/podcasts" className="hover:text-accent transition-colors">البودكاست</Link></li>
                <li><Link to="/videos" className="hover:text-accent transition-colors">المرئيات</Link></li>
                <li><Link to="/submit-poem" className="hover:text-accent transition-colors">قدّم قصيدتك</Link></li>
                <li><Link to="/join" className="hover:text-accent transition-colors">انضم إلى المساحة</Link></li>
              </ul>
            </div>

            <div className="space-y-2.5 col-span-2 sm:col-span-1">
              <h2 className="text-xs font-semibold text-ink">عن المساحة</h2>
              <ul className="space-y-2 text-xs text-ink-secondary">
                <li><Link to="/about" className="hover:text-accent transition-colors">من نحن</Link></li>
                <li><Link to="/editorial-board" className="hover:text-accent transition-colors">هيئة التحرير</Link></li>
                <li><Link to="/editorial-policy" className="hover:text-accent transition-colors">سياسة النشر</Link></li>
                <li><Link to="/privacy" className="hover:text-accent transition-colors">سياسة الخصوصية</Link></li>
                <li><Link to="/terms" className="hover:text-accent transition-colors">شروط الاستخدام</Link></li>
                <li><Link to="/contact" className="hover:text-accent transition-colors">اتصل بنا</Link></li>
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="pt-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-right text-xs text-ink-muted leading-relaxed">
          <p>{settings.general.copyright || '© 2026 مجلة المساحة | ALMASAHA — جميع الحقوق محفوظة.'}</p>
          <p>
            تأسيس وتطوير وإدارة:{' '}
            <Link
              to={FOUNDER_PROFILE_PATH}
              className="font-semibold text-ink hover:text-accent transition-colors"
            >
              {founderName}
            </Link>{' '}
            — طالب لغة عربية ومطور ويب
          </p>
        </div>
      </div>
    </footer>
  );
}
