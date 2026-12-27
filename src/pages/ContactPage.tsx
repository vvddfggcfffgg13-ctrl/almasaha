import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HelpCircle,
  Lightbulb,
  Loader2,
  Mail,
  MessageSquareWarning,
  Send,
} from 'lucide-react';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { useToast } from '../contexts/ToastContext';
import { sanitizeUrl } from '../lib/utils';
import { applyPageSeo, buildBreadcrumbSchema, SITE_ORIGIN } from '../lib/seo';

type InquiryType = 'استفسار' | 'اقتراح' | 'شكوى' | 'مراسلة تحريرية';
type SubmitState = 'idle' | 'submitting' | 'success' | 'error';

const FORMSPREE_ENDPOINT = 'https://formspree.io/f/xqpbwown';

const SOCIAL_LABELS: Array<{ key: 'x' | 'instagram' | 'youtube' | 'telegram' | 'facebook'; label: string }> = [
  { key: 'x', label: 'X (تويتر)' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'telegram', label: 'Telegram' },
  { key: 'facebook', label: 'Facebook' },
];

const FIELD_LABELS: Record<string, string> = {
  name: 'الاسم الكامل',
  email: 'البريد الإلكتروني',
  _replyto: 'البريد الإلكتروني',
  inquiry_type: 'نوع المراسلة',
  subject: 'موضوع الرسالة',
  message: 'نص الرسالة',
};

function normalizeContactEmail(raw: string): string {
  return raw
    .replace(/[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, '')
    .trim()
    .toLowerCase();
}

function formatFormspreeError(status: number, data: unknown): string {
  if (status === 429) {
    return 'تم إرسال عدد كبير من الرسائل خلال وقت قصير. يرجى الانتظار قليلاً ثم المحاولة مجدداً.';
  }

  const payload = data as {
    error?: string;
    errors?: Array<{ field?: string; code?: string; message?: string }>;
  } | null;

  if (payload?.errors && Array.isArray(payload.errors) && payload.errors.length > 0) {
    const details = payload.errors
      .map((item) => {
        const msg = (item.message ?? '').trim();
        const label = item.field ? FIELD_LABELS[item.field] ?? item.field : '';
        return label && msg ? `${label}: ${msg}` : msg || label;
      })
      .filter(Boolean)
      .join(' — ');
    if (details) {
      return `تعذر الإرسال، يرجى المحاولة مجدداً (${details}).`;
    }
  }

  const rawError = (payload?.error ?? '').trim();
  const lower = rawError.toLowerCase();
  if (lower.includes('not verified') || lower.includes('confirm')) {
    return `النموذج لم يُفعّل بعد؛ يرجى تأكيد البريد الإلكتروني في لوحة Formspree (${rawError}).`;
  }
  if (lower.includes('not found')) {
    return `تعذر العثور على رابط استقبال الرسائل (${rawError}).`;
  }
  if (rawError) {
    return `تعذر الإرسال، يرجى المحاولة مجدداً (${rawError}).`;
  }

  return 'تعذر الإرسال، يرجى المحاولة مجدداً.';
}

export function ContactPage() {
  const { settings, contactEmail } = useSiteSettings();
  const { toast } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [inquiryType, setInquiryType] = useState<InquiryType>('استفسار');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitState, setSubmitState] = useState<SubmitState>('idle');
  const [submitError, setSubmitError] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    const desc = `تواصل مع مجلة المساحة للاستفسارات والاقتراحات والشكاوى عبر البريد الرسمي ${contactEmail}.`;
    applyPageSeo({
      title: 'اتصل بنا | مجلة المساحة',
      description: desc,
      path: '/contact',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'ContactPage',
          name: 'اتصل بنا — مجلة المساحة',
          description: desc,
          url: `${SITE_ORIGIN}/contact`,
          inLanguage: 'ar',
          isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
          about: { '@id': `${SITE_ORIGIN}/#organization` },
        },
        buildBreadcrumbSchema([
          { name: 'الرئيسية', path: '/' },
          { name: 'اتصل بنا', path: '/contact' },
        ]),
      ],
    });
  }, [contactEmail]);

  const activeSocials = useMemo(() => {
    return SOCIAL_LABELS.map((item) => {
      const safe = sanitizeUrl(settings.social[item.key]);
      return safe ? { ...item, url: safe } : null;
    }).filter(Boolean) as Array<{ key: string; label: string; url: string }>;
  }, [settings.social]);

  const validate = () => {
    const next: Record<string, string> = {};
    const cleanedEmail = normalizeContactEmail(email);
    if (name.trim().length < 2) next.name = 'يرجى كتابة الاسم الكامل (حرفين على الأقل).';
    if (!cleanedEmail) {
      next.email = 'يرجى إدخال البريد الإلكتروني.';
    } else if (/\s/.test(cleanedEmail)) {
      next.email = 'البريد الإلكتروني يجب ألا يحتوي على مسافات.';
    } else if (!/^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/.test(cleanedEmail)) {
      next.email = 'يرجى إدخال بريد إلكتروني صحيح (مثال: name@example.com).';
    }
    if (subject.trim().length < 3) next.subject = 'يرجى كتابة موضوع واضح للرسالة.';
    if (message.trim().length < 10) next.message = 'يرجى كتابة نص الرسالة (10 أحرف على الأقل).';
    setErrors(next);
    return { ok: Object.keys(next).length === 0, cleanedEmail };
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(contactEmail);
      setCopiedEmail(true);
      toast('تم نسخ البريد الإلكتروني الرسمي.', 'success');
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      toast('تعذّر نسخ البريد الإلكتروني تلقائياً.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitState === 'submitting') return;

    setSubmitError('');
    const { ok, cleanedEmail } = validate();
    if (cleanedEmail !== email) {
      setEmail(cleanedEmail);
    }
    if (!ok) {
      setSubmitState('idle');
      toast('يرجى مراجعة الحقول المطلوبة وإصلاح الأخطاء.', 'error');
      return;
    }

    setSubmitState('submitting');
    try {
      const response = await fetch(FORMSPREE_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: name.trim(),
          email: cleanedEmail,
          _replyto: cleanedEmail,
          inquiry_type: inquiryType,
          subject: subject.trim(),
          _subject: `[${inquiryType}] ${subject.trim()}`,
          message: message.trim(),
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const errorMessage = formatFormspreeError(response.status, data);
        setSubmitError(errorMessage);
        setSubmitState('error');
        toast('تعذر الإرسال، يرجى المحاولة مجدداً.', 'error');
        return;
      }

      setSubmitState('success');
      setName('');
      setEmail('');
      setInquiryType('استفسار');
      setSubject('');
      setMessage('');
      setErrors({});
      toast('تم إرسال الرسالة بنجاح.', 'success');
    } catch {
      setSubmitError('تعذر الاتصال بخادم إرسال الرسائل. تحقق من اتصالك بالإنترنت وحاول مجدداً.');
      setSubmitState('error');
      toast('تعذر الإرسال، يرجى المحاولة مجدداً.', 'error');
    }
  };

  const focusChannel = (type: InquiryType) => {
    setInquiryType(type);
    if (submitState === 'success' || submitState === 'error') {
      setSubmitState('idle');
      setSubmitError('');
    }
    const el = document.getElementById('contact-form');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10 animate-soft-enter">
      {/* Header */}
      <header className="space-y-3 text-center max-w-2xl mx-auto">
        <p className="text-xs font-semibold text-accent">التواصل الرسمي</p>
        <h1 className="text-3xl sm:text-5xl font-bold text-ink">اتصل بنا</h1>
        <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
          {settings.pages.contact_note}
        </p>
      </header>

      {/* Official Email Spotlight Card */}
      <section className="ios-card-lg p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
            <Mail className="w-7 h-7" strokeWidth={1.8} />
          </div>
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-medium text-ink-muted">البريد الإلكتروني الرسمي للمجلة</p>
            <a
              href={`mailto:${contactEmail}`}
              dir="ltr"
              className="block text-xl sm:text-2xl font-bold text-ink hover:text-accent transition-colors break-all text-right"
            >
              {contactEmail}
            </a>
            <p className="text-xs text-ink-muted">
              متاح للاستفسارات العامة، الاقتراحات التحريرية، والشكاوى والملاحظات.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href={`mailto:${contactEmail}`}
            className="ios-tap min-h-[44px] px-6 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>فتح تطبيق البريد</span>
          </a>
          <button
            type="button"
            onClick={handleCopyEmail}
            className="ios-tap min-h-[44px] px-5 rounded-full bg-surface-subtle hover:bg-line text-sm font-medium text-ink inline-flex items-center gap-2 cursor-pointer"
          >
            {copiedEmail ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>{copiedEmail ? 'تم النسخ' : 'نسخ البريد'}</span>
          </button>
        </div>
      </section>

      {/* Dedicated Categories: Inquiries, Suggestions, Complaints */}
      <section className="grid md:grid-cols-3 gap-4" aria-label="أقسام التواصل">
        {[
          {
            type: 'استفسار' as InquiryType,
            title: 'الاستفسارات',
            desc: settings.pages.contact_inquiries,
            icon: HelpCircle,
          },
          {
            type: 'اقتراح' as InquiryType,
            title: 'الاقتراحات',
            desc: settings.pages.contact_suggestions,
            icon: Lightbulb,
          },
          {
            type: 'شكوى' as InquiryType,
            title: 'الشكاوى والملاحظات',
            desc: settings.pages.contact_complaints,
            icon: MessageSquareWarning,
          },
        ].map(({ type, title, desc, icon: Icon }) => (
          <div key={type} className="ios-card p-6 space-y-3 flex flex-col">
            <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center">
              <Icon className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-ink">{title}</h2>
            <p className="text-sm text-ink-secondary leading-relaxed flex-1">{desc}</p>
            <button
              type="button"
              onClick={() => focusChannel(type)}
              className="text-xs font-semibold text-accent hover:underline self-start pt-1 cursor-pointer"
            >
              تجهيز رسالة {type}
            </button>
          </div>
        ))}
      </section>

      {/* Contact Form (Formspree direct submission) */}
      <section id="contact-form" className="ios-card-lg p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h2 className="text-2xl font-bold text-ink">نموذج المراسلة</h2>
          <p className="text-sm text-ink-secondary leading-relaxed">
            اكتب رسالتك هنا لتصل مباشرة إلى بريد المجلة الرسمي، وسنرد عليك عبر البريد الإلكتروني الذي تُدخله في النموذج.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="contact-name" className="text-xs font-semibold text-ink-secondary">
                الاسم الكامل *
              </label>
              <input
                id="contact-name"
                name="name"
                type="text"
                autoComplete="name"
                value={name}
                disabled={submitState === 'submitting'}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) setErrors((p) => ({ ...p, name: '' }));
                  if (submitState === 'success') setSubmitState('idle');
                }}
                placeholder="اكتب اسمك الكامل"
                className="w-full min-h-[46px] px-4 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent disabled:opacity-60"
              />
              {errors.name && <p className="text-xs text-red-600 dark:text-red-400">{errors.name}</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="contact-email" className="text-xs font-semibold text-ink-secondary">
                البريد الإلكتروني *
              </label>
              <input
                id="contact-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                dir="ltr"
                value={email}
                disabled={submitState === 'submitting'}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors((p) => ({ ...p, email: '' }));
                  if (submitState === 'success') setSubmitState('idle');
                }}
                onBlur={() => {
                  const cleaned = normalizeContactEmail(email);
                  if (cleaned !== email) setEmail(cleaned);
                }}
                placeholder="name@example.com"
                className="w-full min-h-[46px] px-4 rounded-xl bg-canvas hairline text-sm text-ink text-right [unicode-bidi:isolate] outline-none focus:border-accent disabled:opacity-60"
              />
              {errors.email && <p className="text-xs text-red-600 dark:text-red-400">{errors.email}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-ink-secondary block">نوع المراسلة</span>
            <input type="hidden" name="inquiry_type" value={inquiryType} />
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-surface-subtle">
              {(['استفسار', 'اقتراح', 'شكوى', 'مراسلة تحريرية'] as InquiryType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={submitState === 'submitting'}
                  onClick={() => {
                    setInquiryType(t);
                    if (submitState === 'success') setSubmitState('idle');
                  }}
                  className={`ios-tap px-4 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors disabled:opacity-60 ${
                    inquiryType === t ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="contact-subject" className="text-xs font-semibold text-ink-secondary">
              موضوع الرسالة *
            </label>
            <input
              id="contact-subject"
              name="subject"
              type="text"
              value={subject}
              disabled={submitState === 'submitting'}
              onChange={(e) => {
                setSubject(e.target.value);
                if (errors.subject) setErrors((p) => ({ ...p, subject: '' }));
                if (submitState === 'success') setSubmitState('idle');
              }}
              placeholder="مثال: استفسار حول نشر مقال ثقافي"
              className="w-full min-h-[46px] px-4 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent disabled:opacity-60"
            />
            {errors.subject && <p className="text-xs text-red-600 dark:text-red-400">{errors.subject}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="contact-message" className="text-xs font-semibold text-ink-secondary">
              نص الرسالة *
            </label>
            <textarea
              id="contact-message"
              name="message"
              rows={5}
              value={message}
              disabled={submitState === 'submitting'}
              onChange={(e) => {
                setMessage(e.target.value);
                if (errors.message) setErrors((p) => ({ ...p, message: '' }));
                if (submitState === 'success') setSubmitState('idle');
              }}
              placeholder="اكتب رسالتك بوضوح..."
              className="w-full p-4 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed outline-none focus:border-accent disabled:opacity-60"
            />
            {errors.message && <p className="text-xs text-red-600 dark:text-red-400">{errors.message}</p>}
          </div>

          {submitState === 'success' && (
            <div
              role="status"
              dir="rtl"
              className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-3 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200 leading-relaxed animate-soft-enter"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <div className="space-y-0.5">
                <p className="font-bold">تم إرسال الرسالة بنجاح</p>
                <p>شكراً لتواصلك مع مجلة المساحة. وصلت رسالتك وسنعاود الرد عليك عبر بريدك الإلكتروني.</p>
              </div>
            </div>
          )}

          {submitState === 'error' && (
            <div
              role="alert"
              dir="rtl"
              className="p-4 rounded-2xl bg-red-500/10 border border-red-500/25 flex items-start gap-3 text-xs sm:text-sm text-red-900 dark:text-red-200 leading-relaxed animate-soft-enter"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <div className="space-y-1">
                <p className="font-bold">{submitError || 'تعذر الإرسال، يرجى المحاولة مجدداً.'}</p>
                <p className="text-xs opacity-90">
                  لم تُمسح بيانات رسالتك؛ يمكنك إعادة المحاولة أو مراسلتنا مباشرة عبر{' '}
                  <a href={`mailto:${contactEmail}`} dir="ltr" className="font-semibold underline">
                    {contactEmail}
                  </a>
                  .
                </p>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitState === 'submitting'}
            className="ios-tap min-h-[46px] px-7 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {submitState === 'submitting' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جارٍ إرسال الرسالة...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>إرسال الرسالة</span>
              </>
            )}
          </button>
        </form>
      </section>

      {/* Active Social Accounts (only when set by Founder) */}
      {activeSocials.length > 0 && (
        <section className="ios-card p-6 space-y-4">
          <h2 className="text-lg font-bold text-ink">حسابات المساحة الرسمية</h2>
          <div className="flex flex-wrap gap-2.5">
            {activeSocials.map((s) => (
              <a
                key={s.key}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="ios-tap px-4 py-2 rounded-full bg-surface-subtle hover:bg-line text-xs font-semibold text-ink inline-flex items-center gap-1.5"
              >
                <span>{s.label}</span>
                <ExternalLink className="w-3.5 h-3.5 text-ink-muted" />
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
