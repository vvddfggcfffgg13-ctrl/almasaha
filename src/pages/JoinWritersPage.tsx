import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpenCheck,
  Check,
  ChevronDown,
  HandHeart,
  Info,
  PenLine,
} from 'lucide-react';
import { normalizeEmailInput, useAuth } from '../contexts/AuthContext';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import {
  AVAILABILITY_OPTIONS,
  EDITOR_DOMAINS,
  JOIN_FAQ,
  JOIN_STEPS,
  JOIN_TRACKS,
  PUBLISHING_POLICY_ACK_LABEL,
  VOLUNTARY_ACK_LABEL,
  VOLUNTARY_NOTICE_PARAGRAPHS,
  VOLUNTARY_NOTICE_TITLE,
  VOLUNTEER_DOMAINS,
  WRITER_SPECIALTIES,
} from '../lib/joinConfig';
import { submitApplication } from '../services/interactionService';
import { applyPageSeo, buildBreadcrumbSchema, SITE_ORIGIN } from '../lib/seo';
import { sanitizeUrl } from '../lib/utils';
import type { ApplicationType } from '../types/database';

const TRACK_ICONS: Record<ApplicationType, typeof PenLine> = {
  writer: PenLine,
  editor: BookOpenCheck,
  volunteer: HandHeart,
};

function validateOptionalLinks(raw: string): boolean {
  const cleaned = raw.trim();
  if (!cleaned) return true;
  const parts = cleaned
    .split(/[\n,،\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.every((p) => Boolean(sanitizeUrl(p)));
}

export function JoinWritersPage() {
  const { user } = useAuth();
  const { contactEmail } = useSiteSettings();
  const formRef = useRef<HTMLDivElement>(null);

  const [track, setTrack] = useState<ApplicationType>('writer');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState(WRITER_SPECIALTIES[0]);
  const [bio, setBio] = useState('');
  const [experience, setExperience] = useState('');
  const [skills, setSkills] = useState('');
  const [availability, setAvailability] = useState(AVAILABILITY_OPTIONS[0]);
  const [writingSamples, setWritingSamples] = useState('');
  const [portfolioLinks, setPortfolioLinks] = useState('');
  const [messageToEditors, setMessageToEditors] = useState('');
  const [volunteerAck, setVolunteerAck] = useState(false);
  const [publishingPolicyAck, setPublishingPolicyAck] = useState(false);
  const [honeypot, setHoneypot] = useState('');

  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [submittedTrack, setSubmittedTrack] = useState<ApplicationType>('writer');
  const [error, setError] = useState('');

  useEffect(() => {
    if (user?.email && !email) {
      setEmail(user.email);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.email]);

  useEffect(() => {
    const desc =
      'انضم إلى مجلة المساحة ككاتب أو محرر أو متطوع للمساهمة في مشروع ثقافي وفكري عربي مستقل.';
    applyPageSeo({
      title: 'انضم إلى المساحة | كاتب، محرر، متطوع',
      description: desc,
      path: '/join',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: 'انضم إلى المساحة',
          description: desc,
          url: `${SITE_ORIGIN}/join`,
          inLanguage: 'ar',
        },
        buildBreadcrumbSchema([
          { name: 'الرئيسية', path: '/' },
          { name: 'انضم إلى المساحة', path: '/join' },
        ]),
      ],
    });
  }, []);

  const selectTrack = (next: ApplicationType, scrollToForm = false) => {
    setTrack(next);
    setError('');
    setDone(false);
    if (next === 'writer') setSpecialty(WRITER_SPECIALTIES[0]);
    else if (next === 'editor') setSpecialty(EDITOR_DOMAINS[0]);
    else setSpecialty(VOLUNTEER_DOMAINS[0]);

    if (scrollToForm && formRef.current) {
      formRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const activeTrack = JOIN_TRACKS.find((t) => t.id === track) ?? JOIN_TRACKS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');

    if (!isSupabaseConfigured) {
      setError(
        'لإرسال الطلبات وحفظها فعلياً، اربط قاعدة بيانات Supabase عبر متغيرات البيئة (راجع SETUP.md).'
      );
      return;
    }

    if (fullName.trim().length < 2) {
      setError('يرجى إدخال الاسم الكامل (حرفان على الأقل).');
      return;
    }

    const cleanedEmail = normalizeEmailInput(email);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanedEmail)) {
      setError('يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }

    if (!volunteerAck) {
      setError('يجب الإقرار بطبيعة المشاركة التطوعية قبل إرسال الطلب.');
      return;
    }

    if (track === 'writer') {
      if (bio.trim().length < 20) {
        setError('يرجى كتابة نبذة تعريفية واضحة (20 حرفاً على الأقل).');
        return;
      }
      if (writingSamples.trim().length < 30) {
        setError('يرجى إرفاق عينة من الكتابة أو رابط عمل سابق (30 حرفاً على الأقل).');
        return;
      }
      if (!publishingPolicyAck) {
        setError('يجب الموافقة على سياسة النشر قبل إرسال طلب الكاتب.');
        return;
      }
    } else if (track === 'editor') {
      if (experience.trim().length < 15 || skills.trim().length < 10) {
        setError('يرجى توضيح مؤهلاتك وخبراتك التحريرية ومهاراتك اللغوية.');
        return;
      }
    } else {
      if (skills.trim().length < 10) {
        setError('يرجى ذكر المهارات التي ترغب في المساهمة بها.');
        return;
      }
    }

    if (!validateOptionalLinks(portfolioLinks)) {
      setError('تأكد من أن الروابط تبدأ بـ https:// أو http:// بشكل صحيح.');
      return;
    }

    setBusy(true);
    try {
      const result = await submitApplication({
        applicationType: track,
        applicantUserId: user?.id ?? null,
        fullName,
        email: cleanedEmail,
        phone,
        specialty,
        bio,
        experience,
        skills,
        availability: track === 'volunteer' ? availability : '',
        writingSamples: track === 'writer' ? writingSamples : '',
        portfolioLinks,
        messageToEditors,
        volunteerAck,
        publishingPolicyAck: track === 'writer' ? publishingPolicyAck : false,
        websiteHp: honeypot,
      });
      if (!result.saved) {
        setError(
          'لم يُحفظ الطلب لأن متصفحك قد يكون ملأ حقلاً مخفياً تلقائياً. يرجى تحديث الصفحة والمحاولة مجدداً.'
        );
        return;
      }
      setSubmittedTrack(track);
      setDone(true);
      if (formRef.current) {
        formRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (err) {
      setError(formatSupabaseError(err, 'تعذّر إرسال الطلب حالياً. حاول لاحقاً.'));
    } finally {
      setBusy(false);
    }
  };

  const domainOptions =
    track === 'writer'
      ? WRITER_SPECIALTIES
      : track === 'editor'
      ? EDITOR_DOMAINS
      : VOLUNTEER_DOMAINS;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-12 animate-soft-enter">
      {/* Masthead */}
      <header className="space-y-4 pb-8 hairline-b max-w-3xl">
        <p className="text-xs font-semibold text-accent">مشاركة ثقافية مستقلة</p>
        <h1 className="font-display text-3xl sm:text-5xl font-bold text-ink leading-tight">
          انضم إلى المساحة
        </h1>
        <p className="text-base text-ink-secondary leading-relaxed">
          المساحة مجلة ثقافية فكرية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات. نؤمن بأن الثقافة مسؤولية مشتركة، وأن الكتابة والفكر والحوار أدوات لصناعة الوعي.
        </p>
        <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
          نفتح أبوابنا للأقلام الجادة والكفاءات التحريرية والمواهب التي ترغب في المساهمة في بناء مشروع ثقافي مستقل، والعمل ضمن فريق يؤمن بقيمة المعرفة والكلمة.
        </p>
      </header>

      {/* Three Clear Tracks */}
      <section className="space-y-5">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-ink">مسارات المشاركة</h2>
          <p className="text-sm text-ink-muted">
            اختر المسار الذي يناسب اهتماماتك ومهاراتك للانتقال مباشرةً إلى النموذج المخصص.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-5">
          {JOIN_TRACKS.map((item) => {
            const Icon = TRACK_ICONS[item.id];
            const selected = track === item.id;
            return (
              <article
                key={item.id}
                className={`ios-card-lg p-6 flex flex-col gap-4 transition-colors ${
                  selected ? 'ring-2 ring-accent/60' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="w-11 h-11 rounded-2xl bg-accent-soft text-accent inline-flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  {selected && (
                    <span className="text-[11px] font-semibold text-accent">المسار المختار</span>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-lg font-bold text-ink">{item.title}</h3>
                  <p className="text-sm text-ink-secondary leading-relaxed">{item.summary}</p>
                </div>

                <div className="space-y-2 flex-1 pt-2 hairline-t">
                  <p className="text-[11px] font-semibold text-ink-muted">{item.itemsHeading}</p>
                  <ul className="space-y-1.5 text-xs text-ink-secondary">
                    {item.items.slice(0, 6).map((label) => (
                      <li key={label} className="flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-accent/70 mt-1.5 shrink-0" />
                        <span>{label}</span>
                      </li>
                    ))}
                    {item.items.length > 6 && (
                      <li className="text-ink-muted">
                        + {item.items.length - 6} مجالات أخرى متاحة داخل النموذج
                      </li>
                    )}
                  </ul>
                </div>

                <p className="text-[11px] text-ink-muted leading-relaxed bg-surface-subtle p-3 rounded-xl">
                  {item.note}
                </p>

                <button
                  type="button"
                  onClick={() => selectTrack(item.id, true)}
                  className={`ios-tap min-h-[44px] w-full rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                    selected
                      ? 'bg-accent text-white hover:bg-accent-hover'
                      : 'bg-surface-subtle text-ink hover:bg-line'
                  }`}
                >
                  {item.buttonLabel}
                </button>
              </article>
            );
          })}
        </div>
      </section>

      {/* Mandatory Voluntary Work Statement */}
      <section
        aria-labelledby="voluntary-notice-heading"
        className="ios-card-lg p-6 sm:p-8 border border-amber-500/30 bg-amber-500/5 space-y-4"
      >
        <div className="flex items-center gap-2.5 text-amber-800 dark:text-amber-300">
          <Info className="w-5 h-5 shrink-0" />
          <h2 id="voluntary-notice-heading" className="text-lg sm:text-xl font-bold">
            {VOLUNTARY_NOTICE_TITLE}
          </h2>
        </div>
        <div className="space-y-3 text-sm text-ink-secondary leading-relaxed">
          {VOLUNTARY_NOTICE_PARAGRAPHS.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>

      {/* Steps */}
      <section className="space-y-5">
        <h2 className="text-xl sm:text-2xl font-bold text-ink">خطوات التقديم والمراجعة</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {JOIN_STEPS.map((step, index) => (
            <div key={step.title} className="ios-card p-5 space-y-2">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-accent-soft text-accent text-xs font-mono font-bold tabular-nums">
                {index + 1}
              </span>
              <h3 className="text-sm font-bold text-ink">{step.title}</h3>
              <p className="text-xs text-ink-muted leading-relaxed">{step.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Dynamic Single Form */}
      <section ref={formRef} id="join-form" className="scroll-mt-20 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold text-ink">{activeTrack.title}</h2>
            <p className="text-xs text-ink-muted">
              تُحفظ الطلبات بسرية تامة داخل لوحة الإدارة ولا تُعرض للعامة.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle self-start">
            {JOIN_TRACKS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTrack(t.id, false)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                  track === t.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {t.shortTitle}
              </button>
            ))}
          </div>
        </div>

        {done ? (
          <div className="ios-card-lg p-8 sm:p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center mx-auto">
              <Check className="w-6 h-6" />
            </div>
            <h3 className="text-2xl font-bold text-ink">تم استلام طلبك بنجاح</h3>
            <p className="text-sm text-ink-secondary leading-relaxed max-w-xl mx-auto">
              حُفظ طلبك ضمن مسار «
              {submittedTrack === 'editor'
                ? 'محرر'
                : submittedTrack === 'volunteer'
                ? 'متطوع'
                : 'كاتب'}
              » في نظام الإدارة للمراجعة.{' '}
              <span className="font-medium text-ink">
                لا يُرسل الموقع بريداً إلكترونياً تلقائياً في المرحلة الحالية؛
              </span>{' '}
              سيتواصل معك فريق المجلة عبر البريد الرسمي{' '}
              <a href={`mailto:${contactEmail}`} dir="ltr" className="text-accent hover:underline">
                {contactEmail}
              </a>{' '}
              أو من خلال إشعارات حسابك عند اتخاذ القرار.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setDone(false);
                  setBio('');
                  setExperience('');
                  setSkills('');
                  setWritingSamples('');
                  setPortfolioLinks('');
                  setMessageToEditors('');
                  setVolunteerAck(false);
                  setPublishingPolicyAck(false);
                }}
                className="ios-tap px-5 min-h-[42px] rounded-full bg-surface-subtle text-xs font-semibold text-ink cursor-pointer"
              >
                إرسال طلب في مسار آخر
              </button>
              <Link
                to="/"
                className="ios-tap inline-flex items-center px-5 min-h-[42px] rounded-full bg-accent text-white text-xs font-semibold"
              >
                العودة إلى الرئيسية
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="ios-card-lg p-6 sm:p-8 space-y-5" noValidate>
            {/* Honeypot anti-spam field */}
            <div className="sr-only" aria-hidden="true">
              <label htmlFor="jw-extra-blank-check">لا تملأ هذا الحقل</label>
              <input
                id="jw-extra-blank-check"
                name="extra_blank_check"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                value={honeypot}
                onFocus={(e) => e.currentTarget.blur()}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label htmlFor="jw-name" className="text-xs font-medium text-ink-secondary">
                  الاسم الكامل *
                </label>
                <input
                  id="jw-name"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="الاسم الثلاثي أو اسم القلم"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="jw-email" className="text-xs font-medium text-ink-secondary">
                  البريد الإلكتروني *
                </label>
                <input
                  id="jw-email"
                  type="email"
                  dir="ltr"
                  inputMode="email"
                  autoComplete="email"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={() => setEmail((prev) => normalizeEmailInput(prev))}
                  placeholder="name@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right [unicode-bidi:isolate] outline-none focus:border-accent"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label htmlFor="jw-phone" className="text-xs font-medium text-ink-secondary">
                  رقم الهاتف (اختياري)
                </label>
                <input
                  id="jw-phone"
                  type="tel"
                  dir="ltr"
                  inputMode="tel"
                  autoComplete="tel"
                  spellCheck={false}
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+964 ..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right [unicode-bidi:isolate] outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="jw-spec" className="text-xs font-medium text-ink-secondary">
                  {track === 'writer'
                    ? 'التخصص الثقافي *'
                    : track === 'editor'
                    ? 'مجال التحرير *'
                    : 'مجال التطوع *'}
                </label>
                <select
                  id="jw-spec"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                >
                  {domainOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Writer-specific fields */}
            {track === 'writer' && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="jw-bio" className="text-xs font-medium text-ink-secondary">
                    نبذة تعريفية *
                  </label>
                  <textarea
                    id="jw-bio"
                    rows={4}
                    required
                    maxLength={4000}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="عرّفنا باهتماماتك المعرفية وتجربتك في الكتابة..."
                    className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="jw-exp" className="text-xs font-medium text-ink-secondary">
                    الخبرات السابقة (اختياري)
                  </label>
                  <textarea
                    id="jw-exp"
                    rows={3}
                    maxLength={4000}
                    value={experience}
                    onChange={(e) => setExperience(e.target.value)}
                    placeholder="منصات أو صحف أو مجلات أو أبحاث سابقة شاركت فيها..."
                    className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="jw-samples" className="text-xs font-medium text-ink-secondary">
                    عينة من الكتابة أو رابط عمل سابق *
                  </label>
                  <textarea
                    id="jw-samples"
                    rows={6}
                    required
                    maxLength={12000}
                    value={writingSamples}
                    onChange={(e) => setWritingSamples(e.target.value)}
                    placeholder="أضف مقتطفاً أو نصاً قصيراً يمثّل أسلوبك أو رابطاً لمقال منشور..."
                    className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>
              </>
            )}

            {/* Editor-specific fields */}
            {track === 'editor' && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="jw-ed-exp" className="text-xs font-medium text-ink-secondary">
                    المؤهلات والخبرات التحريرية *
                  </label>
                  <textarea
                    id="jw-ed-exp"
                    rows={4}
                    required
                    maxLength={4000}
                    value={experience}
                    onChange={(e) => setExperience(e.target.value)}
                    placeholder="تخصصك، خبرتك في التدقيق أو التحرير الأدبي والفكري..."
                    className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="jw-ed-skills" className="text-xs font-medium text-ink-secondary">
                    المهارات اللغوية *
                  </label>
                  <textarea
                    id="jw-ed-skills"
                    rows={3}
                    required
                    maxLength={3000}
                    value={skills}
                    onChange={(e) => setSkills(e.target.value)}
                    placeholder="النحو والإملاء والأسلوب العربي، أو لغات أخرى تساعد في المراجعة..."
                    className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="jw-ed-bio" className="text-xs font-medium text-ink-secondary">
                    الخبرة في العمل الثقافي أو الإعلامي (اختياري)
                  </label>
                  <textarea
                    id="jw-ed-bio"
                    rows={3}
                    maxLength={4000}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="مبادرات، مجلات، تحرير كتب، أو عمل ثقافي سابق..."
                    className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>
              </>
            )}

            {/* Volunteer-specific fields */}
            {track === 'volunteer' && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="jw-vol-skills" className="text-xs font-medium text-ink-secondary">
                    المهارات *
                  </label>
                  <textarea
                    id="jw-vol-skills"
                    rows={3}
                    required
                    maxLength={3000}
                    value={skills}
                    onChange={(e) => setSkills(e.target.value)}
                    placeholder="اذكر أبرز مهاراتك وأدواتك (تصميم، سوشيال ميديا، مونتاج، برمجة، بحث...)..."
                    className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="jw-vol-exp" className="text-xs font-medium text-ink-secondary">
                    الخبرات (اختياري)
                  </label>
                  <textarea
                    id="jw-vol-exp"
                    rows={3}
                    maxLength={4000}
                    value={experience}
                    onChange={(e) => setExperience(e.target.value)}
                    placeholder="مشاريع أو تجارب تطوعية أو مهنية سابقة..."
                    className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="jw-vol-time" className="text-xs font-medium text-ink-secondary">
                    الوقت التقريبي المتاح للمساهمة (اختياري)
                  </label>
                  <select
                    id="jw-vol-time"
                    value={availability}
                    onChange={(e) => setAvailability(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  >
                    {AVAILABILITY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {/* Shared optional links & message */}
            <div className="space-y-1.5">
              <label htmlFor="jw-links" className="text-xs font-medium text-ink-secondary">
                {track === 'writer'
                  ? 'روابط الأعمال المنشورة إن وجدت (اختياري)'
                  : 'روابط الأعمال أو نماذج سابقة إن وجدت (اختياري)'}
              </label>
              <input
                id="jw-links"
                type="text"
                dir="ltr"
                maxLength={2000}
                value={portfolioLinks}
                onChange={(e) => setPortfolioLinks(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="jw-msg" className="text-xs font-medium text-ink-secondary">
                {track === 'volunteer'
                  ? 'رسالة تعريفية (اختياري)'
                  : 'رسالة إلى هيئة التحرير (اختياري)'}
              </label>
              <textarea
                id="jw-msg"
                rows={3}
                maxLength={4000}
                value={messageToEditors}
                onChange={(e) => setMessageToEditors(e.target.value)}
                placeholder="أي تفاصيل أو أفكار إضافية ترغب في مشاركتها مع فريق المساحة..."
                className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
            </div>

            {/* Mandatory Acknowledgements */}
            <div className="p-4 sm:p-5 rounded-2xl bg-surface-subtle hairline space-y-3">
              <label className="flex items-start gap-3 text-xs sm:text-sm text-ink cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={volunteerAck}
                  onChange={(e) => setVolunteerAck(e.target.checked)}
                  required
                  className="mt-1 w-4 h-4 accent-[var(--brand-accent)] shrink-0"
                />
                <span>{VOLUNTARY_ACK_LABEL}</span>
              </label>

              {track === 'writer' && (
                <label className="flex items-start gap-3 text-xs sm:text-sm text-ink-secondary cursor-pointer leading-relaxed pt-2 hairline-t">
                  <input
                    type="checkbox"
                    checked={publishingPolicyAck}
                    onChange={(e) => setPublishingPolicyAck(e.target.checked)}
                    required
                    className="mt-1 w-4 h-4 accent-[var(--brand-accent)] shrink-0"
                  />
                  <span>
                    {PUBLISHING_POLICY_ACK_LABEL}{' '}
                    <Link to="/editorial-policy" className="text-accent underline">
                      اقرأ سياسة النشر
                    </Link>
                  </span>
                </label>
              )}
            </div>

            {error && (
              <p role="alert" className="text-xs text-red-700 dark:text-red-400 leading-relaxed">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="submit"
                disabled={busy || !volunteerAck || (track === 'writer' && !publishingPolicyAck)}
                className="ios-tap px-8 min-h-[46px] rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'جارٍ إرسال الطلب...' : 'إرسال الطلب'}
              </button>
              <span className="text-[11px] text-ink-muted">
                الاستفسارات المباشرة:{' '}
                <a href={`mailto:${contactEmail}`} dir="ltr" className="text-accent hover:underline">
                  {contactEmail}
                </a>
              </span>
            </div>
          </form>
        )}
      </section>

      {/* FAQ */}
      <section className="space-y-4 pt-4 hairline-t">
        <h2 className="text-xl sm:text-2xl font-bold text-ink">أسئلة شائعة حول المشاركة</h2>
        <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          {JOIN_FAQ.map((item, idx) => {
            const expanded = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(expanded ? null : idx)}
                  aria-expanded={expanded}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-right text-sm font-semibold text-ink hover:bg-surface-subtle/50 cursor-pointer"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-ink-muted shrink-0 transition-transform ${
                      expanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <p className="px-5 pb-4 text-sm text-ink-secondary leading-relaxed">{item.a}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
