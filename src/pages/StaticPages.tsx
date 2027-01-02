import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail, Users } from 'lucide-react';
import { fetchAuthors, peekAuthors } from '../services/contentService';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { useSiteControl } from '../contexts/SiteControlContext';
import { formatSupabaseError } from '../lib/supabase';
import {
  applyPageSeo,
  buildAboutSchema,
  buildBreadcrumbSchema,
  FOUNDER_ATTRIBUTION,
  FOUNDER_FULL_NAME,
  FOUNDER_PROFILE_PATH,
  FOUNDER_ROLE,
  SITE_ORIGIN,
} from '../lib/seo';
import { EmptyState } from '../components/ui/EmptyState';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { resolveVerificationBadge } from '../lib/verification';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import type { Author } from '../types/database';

/**
 * يعرض نصاً مقسماً بأسطر ## كعناوين وفقرات آمنة بدون استخدام HTML خام
 */
function StructuredArabicText({ text }: { text: string }) {
  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-6">
      {blocks.map((block, idx) => {
        const lines = block.split('\n');
        const first = lines[0]?.trim() ?? '';
        if (first.startsWith('## ')) {
          const heading = first.replace(/^##\s+/, '').trim();
          const body = lines.slice(1).join('\n').trim();
          return (
            <section key={idx} className="ios-card p-6 sm:p-7 space-y-2.5">
              <h2 className="text-xl font-bold text-ink">{heading}</h2>
              {body && (
                <p className="text-[15px] sm:text-base text-ink-secondary leading-[1.9] whitespace-pre-line">
                  {body}
                </p>
              )}
            </section>
          );
        }
        return (
          <div key={idx} className="ios-card p-6 sm:p-7">
            <p className="text-[15px] sm:text-base text-ink-secondary leading-[1.9] whitespace-pre-line">
              {block}
            </p>
          </div>
        );
      })}
    </div>
  );
}

export function StaticPage({
  page,
}: {
  page: 'about' | 'editorial-board' | 'privacy' | 'terms' | 'editorial-policy';
}) {
  const { settings, contactEmail } = useSiteSettings();
  const { showButton } = useSiteControl();
  const cachedBoard =
    page === 'editorial-board' ? peekAuthors({ editorialBoardOnly: true }) : undefined;
  const [board, setBoard] = useState<Author[]>(() => cachedBoard ?? []);
  const [boardLoading, setBoardLoading] = useState(
    () => page === 'editorial-board' && cachedBoard === undefined
  );
  const [boardError, setBoardError] = useState('');

  useEffect(() => {
    if (page === 'editorial-board') {
      const nextCached = peekAuthors({ editorialBoardOnly: true });
      if (nextCached) {
        setBoard(nextCached);
        setBoardLoading(false);
      } else {
        setBoardLoading(true);
      }
      setBoardError('');
      fetchAuthors({ editorialBoardOnly: true })
        .then(setBoard)
        .catch((err) => setBoardError(formatSupabaseError(err, 'تعذّر تحميل هيئة التحرير.')))
        .finally(() => setBoardLoading(false));
    }
    const pageMeta: Record<typeof page, { title: string; description: string; schemaType: string }> = {
      about: {
        title: 'من نحن - مجلة المساحة',
        description: settings.pages.about_intro,
        schemaType: 'AboutPage',
      },
      'editorial-board': {
        title: 'هيئة التحرير - مجلة المساحة',
        description: 'تعرّف على أعضاء هيئة التحرير في مجلة المساحة الثقافية والفكرية.',
        schemaType: 'CollectionPage',
      },
      privacy: {
        title: 'سياسة الخصوصية - مجلة المساحة',
        description: 'كيف تتعامل مجلة المساحة مع بيانات الحسابات والمراسلات والتعليقات والنشرة البريدية.',
        schemaType: 'WebPage',
      },
      terms: {
        title: 'شروط الاستخدام - مجلة المساحة',
        description: 'القواعد والشروط المنظمة لاستخدام منصة مجلة المساحة وحقوق الملكية الفكرية.',
        schemaType: 'WebPage',
      },
      'editorial-policy': {
        title: 'سياسة النشر - مجلة المساحة',
        description: 'المعايير التحريرية والضوابط المهنية المعتمدة للنشر في مجلة المساحة.',
        schemaType: 'WebPage',
      },
    };
    const meta = pageMeta[page];
    applyPageSeo({
      title: meta.title,
      description: meta.description,
      path: `/${page}`,
      jsonLd:
        page === 'about'
          ? buildAboutSchema(meta.description)
          : [
              {
                '@context': 'https://schema.org',
                '@type': meta.schemaType,
                name: meta.title,
                description: meta.description,
                url: `${SITE_ORIGIN}/${page}`,
                inLanguage: 'ar',
                isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
                about: { '@id': `${SITE_ORIGIN}/#organization` },
              },
              buildBreadcrumbSchema([
                { name: 'الرئيسية', path: '/' },
                { name: meta.title.replace(/\s*[|\-]\s*(?:مجلة\s+)?المساحة$/, ''), path: `/${page}` },
              ]),
            ],
    });
  }, [page, settings.pages.about_intro]);

  if (page === 'editorial-board') {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 animate-soft-enter">
        <EditorialPageHeader
          kicker="فريق المجلة"
          title="هيئة التحرير"
          description="أعضاء هيئة التحرير المعتمدون في قاعدة بيانات مجلة المساحة."
        />

        {boardError && (
          <div className="ios-card p-4 text-xs text-red-700 dark:text-red-400">{boardError}</div>
        )}

        {boardLoading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="ios-card h-52 animate-pulse bg-surface-subtle" />
            ))}
          </div>
        ) : board.length === 0 ? (
          <EmptyState
            icon={<Users className="w-7 h-7" />}
            title="لم تُضف أسماء هيئة التحرير بعد"
            description="يتم عرض أعضاء هيئة التحرير الفعليين من قاعدة البيانات هنا فور إضافتهم من لوحة الإدارة. لا تُستخدم أي أسماء تجريبية أو وهمية."
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {board.map((m) => (
              <Link key={m.id} to={`/author/${m.slug}`} className="ios-tap editorial-card-hover ios-card p-6 space-y-4">
                <div className="w-20 h-20 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-2xl text-ink overflow-hidden">
                  {m.avatar_url ? (
                    <img
                      src={m.avatar_url}
                      alt={m.display_name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    m.display_name.slice(0, 1)
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h2 className="font-bold text-lg text-ink">{m.display_name}</h2>
                    <VerificationBadge
                      type={resolveVerificationBadge({
                        explicitBadge: null,
                        targetType: 'author',
                        isEditorialBoard: true,
                      })}
                      size="md"
                    />
                  </div>
                  {m.title && <p className="text-xs text-accent font-semibold">{m.title}</p>}
                </div>
                {m.bio && (
                  <p className="text-sm text-ink-secondary leading-relaxed">{m.bio}</p>
                )}
              </Link>
            ))}
          </div>
        )}

        <section className="ios-card p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-accent">المؤسس والإدارة</p>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-ink">{FOUNDER_FULL_NAME}</h2>
              <VerificationBadge type="founder_dev" size="md" showLabel />
            </div>
            <p className="text-sm text-ink-secondary">{FOUNDER_ROLE}</p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Link
              to={FOUNDER_PROFILE_PATH}
              className="ios-tap px-5 py-2.5 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <span>صفحة المؤسس</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/about"
              className="ios-tap px-5 py-2.5 rounded-full bg-surface-subtle text-ink text-xs font-semibold inline-flex items-center"
            >
              من نحن
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (page === 'about') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 animate-soft-enter">
        <EditorialPageHeader
          align="center"
          kicker="الهوية والرؤية"
          title="من نحن"
          description={`${settings.general.tagline} · ${settings.general.identity}`}
        />

        <section className="ios-card-lg p-7 sm:p-10 space-y-4">
          <h2 className="text-xl font-bold text-ink">عن {settings.general.site_name}</h2>
          <p className="text-base text-ink-secondary leading-[1.95] whitespace-pre-line">
            {settings.pages.about_intro}
          </p>
        </section>

        <div className="grid md:grid-cols-2 gap-5">
          <section className="ios-card p-6 sm:p-7 space-y-2.5">
            <h2 className="text-lg font-bold text-ink">رسالتنا</h2>
            <p className="text-sm sm:text-[15px] text-ink-secondary leading-[1.9] whitespace-pre-line">
              {settings.pages.about_mission}
            </p>
          </section>
          <section className="ios-card p-6 sm:p-7 space-y-2.5">
            <h2 className="text-lg font-bold text-ink">رؤيتنا</h2>
            <p className="text-sm sm:text-[15px] text-ink-secondary leading-[1.9] whitespace-pre-line">
              {settings.pages.about_vision}
            </p>
          </section>
        </div>

        <section className="ios-card p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-accent">المؤسس والإدارة</p>
            <h2 className="text-xl font-bold text-ink">{FOUNDER_FULL_NAME}</h2>
            <p className="text-sm sm:text-[15px] text-ink-secondary leading-relaxed">
              {FOUNDER_ATTRIBUTION}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Link
              to={FOUNDER_PROFILE_PATH}
              className="ios-tap px-5 py-2.5 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <span>صفحة المؤسس</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/editorial-board"
              className="ios-tap px-5 py-2.5 rounded-full bg-surface-subtle text-ink text-xs font-semibold inline-flex items-center"
            >
              هيئة التحرير
            </Link>
          </div>
        </section>

        <section className="ios-card p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-ink">للتواصل مع إدارة المجلة</h3>
            <a
              href={`mailto:${contactEmail}`}
              dir="ltr"
              className="text-sm text-accent font-medium hover:underline inline-block"
            >
              {contactEmail}
            </a>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/contact"
              className="ios-tap px-5 py-2.5 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Mail className="w-4 h-4" />
              <span>اتصل بنا</span>
            </Link>
            <Link
              to="/join"
              className="ios-tap px-5 py-2.5 rounded-full bg-surface-subtle text-ink text-xs font-semibold"
            >
              انضم إلى المساحة
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const meta =
    page === 'privacy'
      ? {
          kicker: 'حماية البيانات',
          title: 'سياسة الخصوصية',
          subtitle: 'توضح هذه الصفحة كيف تتعامل مجلة المساحة مع بيانات الحسابات والمراسلات والتعليقات.',
          text: settings.pages.privacy_content,
        }
      : page === 'terms'
      ? {
          kicker: 'القواعد القانونية',
          title: 'شروط الاستخدام',
          subtitle: 'القواعد المنظمة لاستخدام منصة المساحة والتعليقات والمحتوى المنشور.',
          text: settings.pages.terms_content,
        }
      : {
          kicker: 'معايير التحرير',
          title: 'سياسة النشر',
          subtitle: 'الضوابط المهنية والأخلاقية المعتمدة في تحرير ونشر المواد.',
          text: settings.pages.editorial_policy_content,
        };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 animate-soft-enter">
      <EditorialPageHeader
        kicker={meta.kicker}
        title={meta.title}
        description={meta.subtitle}
      />

      <StructuredArabicText text={meta.text} />

      <div className="ios-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-ink-secondary">
          لأي استفسار بخصوص {meta.title}، راسلنا عبر البريد الرسمي:{' '}
          <a href={`mailto:${contactEmail}`} dir="ltr" className="text-accent font-semibold hover:underline">
            {contactEmail}
          </a>
        </p>
        {showButton('contact') && (
          <Link to="/contact" className="ios-tap px-5 py-2 rounded-full bg-surface-subtle text-xs font-semibold text-ink shrink-0">
            صفحة التواصل
          </Link>
        )}
      </div>
    </div>
  );
}

export function NotFoundPage() {
  useEffect(() => {
    applyPageSeo({
      title: 'الصفحة غير موجودة | المساحة',
      description: 'الصفحة التي تبحث عنها غير متوفرة.',
      noindex: true,
    });
  }, []);

  return (
    <div className="max-w-2xl mx-auto px-4 py-24 text-center space-y-5 animate-soft-enter">
      <p className="text-7xl font-bold text-ink-muted/40 tabular-nums">404</p>
      <h1 className="text-3xl sm:text-4xl font-bold text-ink">الصفحة غير موجودة</h1>
      <p className="text-sm text-ink-secondary leading-relaxed">
        يبدو أن الرابط الذي تبحث عنه قد انتقل أو لم يعد متاحاً.
      </p>
      <Link
        to="/"
        className="ios-tap inline-flex items-center min-h-[44px] px-7 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold"
      >
        العودة إلى الصفحة الرئيسية
      </Link>
    </div>
  );
}
