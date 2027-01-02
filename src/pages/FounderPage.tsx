import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, FileText, Mail, PenLine, Share2, Users } from 'lucide-react';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { useSiteControl } from '../contexts/SiteControlContext';
import { useToast } from '../contexts/ToastContext';
import { shareContent } from '../lib/utils';
import {
  applyPageSeo,
  buildFounderSchema,
  FOUNDER_DESCRIPTION,
  FOUNDER_FULL_NAME,
  FOUNDER_PROFILE_PATH,
  FOUNDER_ROLE,
  SITE_NAME_FULL,
} from '../lib/seo';
import { ShareButtons } from '../components/ui/ShareButtons';
import { VerificationBadge } from '../components/ui/VerificationBadge';

const FOUNDER_SEO_TITLE = `${FOUNDER_FULL_NAME} - ${FOUNDER_ROLE}`;
const FOUNDER_SEO_DESCRIPTION = FOUNDER_DESCRIPTION;

export function FounderPage() {
  const { contactEmail } = useSiteSettings();
  const { showButton } = useSiteControl();
  const { toast } = useToast();

  useEffect(() => {
    applyPageSeo({
      title: FOUNDER_SEO_TITLE,
      description: FOUNDER_SEO_DESCRIPTION,
      path: FOUNDER_PROFILE_PATH,
      type: 'profile',
      siteJsonLdDescription: 'مجلة ثقافية فكرية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.',
      jsonLd: buildFounderSchema(),
    });
  }, []);

  const handleShare = async () => {
    try {
      const res = await shareContent(
        FOUNDER_SEO_TITLE,
        FOUNDER_SEO_DESCRIPTION,
        FOUNDER_PROFILE_PATH
      );
      toast(res === 'copied' ? 'تم نسخ رابط صفحة المؤسس.' : 'تمت المشاركة.', 'success');
    } catch {
      toast('تعذّر نسخ الرابط.', 'error');
    }
  };

  return (
    <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 animate-soft-enter">
      {/* Breadcrumb */}
      <nav aria-label="مسار التنقل" className="text-xs text-ink-muted flex flex-wrap items-center gap-2">
        <Link to="/" className="hover:text-accent transition-colors">
          الرئيسية
        </Link>
        <span aria-hidden="true">/</span>
        <Link to="/about" className="hover:text-accent transition-colors">
          من نحن
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-ink font-medium">{FOUNDER_FULL_NAME}</span>
      </nav>

      {/* Founder Identity Header */}
      <header className="ios-card-lg p-7 sm:p-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-6">
          <div
            aria-hidden="true"
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-surface-subtle hairline flex items-center justify-center shrink-0"
          >
            <img
              src="/almasaha-symbol-black.svg"
              alt=""
              width={44}
              height={44}
              className="w-10 h-10 sm:w-11 sm:h-11 dark:hidden"
            />
            <img
              src="/almasaha-symbol-ivory.svg"
              alt=""
              width={44}
              height={44}
              className="w-10 h-10 sm:w-11 sm:h-11 hidden dark:block"
            />
          </div>

          <div className="space-y-2 min-w-0 flex-1">
            <p className="editorial-kicker">المؤسس والإدارة</p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink leading-[1.22]">
                {FOUNDER_FULL_NAME}
              </h1>
              <VerificationBadge type="founder_dev" size="lg" showLabel />
            </div>
            <p className="text-base sm:text-lg font-medium text-ink-secondary">
              {FOUNDER_ROLE}
            </p>
          </div>
        </div>

        <p className="text-sm sm:text-base text-ink-secondary leading-[1.9] max-w-2xl">
          {FOUNDER_SEO_DESCRIPTION}
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Link
            to="/about"
            className="ios-tap min-h-[42px] px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <BookOpen className="w-4 h-4" />
            <span>عن مجلة المساحة</span>
          </Link>
          <button
            type="button"
            onClick={handleShare}
            className="ios-tap min-h-[42px] px-4 rounded-full bg-surface-subtle hover:bg-line text-xs sm:text-sm font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span>مشاركة الصفحة</span>
          </button>
        </div>

        <div className="pt-4 hairline-t">
          <ShareButtons
            title={FOUNDER_SEO_TITLE}
            description={FOUNDER_SEO_DESCRIPTION}
            path={FOUNDER_PROFILE_PATH}
          />
        </div>
      </header>

      {/* Official Magazine Information */}
      <section className="ios-card p-6 sm:p-8 space-y-5" aria-labelledby="magazine-info-heading">
        <div className="space-y-1 pb-3 editorial-rule-subtle">
          <p className="editorial-kicker">الانتماء المؤسسي</p>
          <h2 id="magazine-info-heading" className="text-xl sm:text-2xl font-bold text-ink">
            {SITE_NAME_FULL}
          </h2>
        </div>

        <p className="text-sm sm:text-base text-ink-secondary leading-[1.9]">
          مجلة ثقافية فكرية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.
        </p>

        <dl className="grid sm:grid-cols-2 gap-4 pt-4 hairline-t text-sm">
          <div className="space-y-1">
            <dt className="text-xs font-medium text-ink-muted">الاسم الرسمي للمؤسس والمدير</dt>
            <dd className="font-semibold text-ink">{FOUNDER_FULL_NAME}</dd>
          </div>
          <div className="space-y-1">
            <dt className="text-xs font-medium text-ink-muted">الصفة الرسمية</dt>
            <dd className="font-semibold text-ink">{FOUNDER_ROLE}</dd>
          </div>
          <div className="space-y-1">
            <dt className="text-xs font-medium text-ink-muted">المجلة</dt>
            <dd className="font-semibold text-ink">
              <Link to="/" className="text-accent hover:underline">
                {SITE_NAME_FULL}
              </Link>
            </dd>
          </div>
          <div className="space-y-1">
            <dt className="text-xs font-medium text-ink-muted">البريد الرسمي للمجلة</dt>
            <dd>
              <a
                href={`mailto:${contactEmail}`}
                dir="ltr"
                className="font-semibold text-accent hover:underline inline-block"
              >
                {contactEmail}
              </a>
            </dd>
          </div>
        </dl>
      </section>

      {/* Editorial Internal Links */}
      <section className="space-y-4" aria-labelledby="editorial-links-heading">
        <h2 id="editorial-links-heading" className="text-lg sm:text-xl font-bold text-ink">
          روابط تحريرية ومؤسسية
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          {showButton('about') && (
            <Link
              to="/about"
              className="ios-tap editorial-card-hover ios-card p-5 flex items-center justify-between gap-4 group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-sm text-ink group-hover:text-accent transition-colors">
                    من نحن
                  </p>
                  <p className="text-xs text-ink-muted truncate">هوية مجلة المساحة ورسالتها ورؤيتها</p>
                </div>
              </div>
              <ArrowLeft className="w-4 h-4 text-ink-muted group-hover:text-accent shrink-0" />
            </Link>
          )}

          {showButton('editorial_board') && (
            <Link
              to="/editorial-board"
              className="ios-tap editorial-card-hover ios-card p-5 flex items-center justify-between gap-4 group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-sm text-ink group-hover:text-accent transition-colors">
                    هيئة التحرير
                  </p>
                  <p className="text-xs text-ink-muted truncate">أعضاء هيئة التحرير المعتمدون</p>
                </div>
              </div>
              <ArrowLeft className="w-4 h-4 text-ink-muted group-hover:text-accent shrink-0" />
            </Link>
          )}

          {showButton('policies') && (
            <Link
              to="/editorial-policy"
              className="ios-tap editorial-card-hover ios-card p-5 flex items-center justify-between gap-4 group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-sm text-ink group-hover:text-accent transition-colors">
                    سياسة النشر
                  </p>
                  <p className="text-xs text-ink-muted truncate">الضوابط والمعايير التحريرية للمجلة</p>
                </div>
              </div>
              <ArrowLeft className="w-4 h-4 text-ink-muted group-hover:text-accent shrink-0" />
            </Link>
          )}

          {showButton('contact') && (
            <Link
              to="/contact"
              className="ios-tap editorial-card-hover ios-card p-5 flex items-center justify-between gap-4 group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-sm text-ink group-hover:text-accent transition-colors">
                    اتصل بنا
                  </p>
                  <p className="text-xs text-ink-muted truncate">المراسلات الرسمية مع إدارة المجلة</p>
                </div>
              </div>
              <ArrowLeft className="w-4 h-4 text-ink-muted group-hover:text-accent shrink-0" />
            </Link>
          )}
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
          <Link to="/" className="hover:text-accent transition-colors">
            الصفحة الرئيسية
          </Link>
          {showButton('authors') && (
            <>
              <span aria-hidden="true">·</span>
              <Link to="/authors" className="hover:text-accent transition-colors">
                كتّاب المجلة
              </Link>
            </>
          )}
          {showButton('join') && (
            <>
              <span aria-hidden="true">·</span>
              <Link to="/join" className="inline-flex items-center gap-1 hover:text-accent transition-colors">
                <PenLine className="w-3.5 h-3.5" />
                <span>انضم إلى المساحة</span>
              </Link>
            </>
          )}
        </div>
      </section>
    </article>
  );
}
