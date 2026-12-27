import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  HelpCircle,
  Lightbulb,
  Mail,
  MessageSquareWarning,
  Send,
} from 'lucide-react';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { useToast } from '../contexts/ToastContext';
import { sanitizeUrl } from '../lib/utils';
import { applyPageSeo, buildBreadcrumbSchema, SITE_ORIGIN } from '../lib/seo';

type InquiryType = 'استفسار' | 'اقتراح' | 'شكوى' | 'مراسلة تحريرية';

const SOCIAL_LABELS: Array<{ key: 'x' | 'instagram' | 'youtube' | 'telegram' | 'facebook'; label: string }> = [
  { key: 'x', label: 'X (تويتر)' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'telegram', label: 'Telegram' },
  { key: 'facebook', label: 'Facebook' },
];

export function ContactPage() {
  const { settings, contactEmail } = useSiteSettings();
  const { toast } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [inquiryType, setInquiryType] = useState<InquiryType>('استفسار');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [preparedMailto, setPreparedMailto] = useState<{ href: string; text: string } | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    const desc = `تواصل مع مجلة المساحة للاستفسارات والاقتراحات والشكاوى عبر البريد الرسمي ${contactEmail}.`;
    applyPageSeo({
      title: 'اتصل بنا | المساحة',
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
    if (name.trim().length < 2) next.name = 'يرجى كتابة الاسم الكامل (حرفين على الأقل).';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      next.email = 'يرجى إدخال بريد إلكتروني صحيح.';
    }
    if (subject.trim().length < 3) next.subject = 'يرجى كتابة موضوع واضح للرسالة.';
    if (message.trim().length < 10) next.message = 'يرجى كتابة نص الرسالة (10 أحرف على الأقل).';
    setErrors(next);
    return Object.keys(next).length === 0;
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

  const handlePrepareMessage = (e: React.FormEvent) => {
    e.preventDefault();
    setPreparedMailto(null);
    if (!validate()) {
      toast('يرجى مراجعة الحقول المطلوبة وإصلاح الأخطاء.', 'error');
      return;
    }

    const fullSubject = `[${inquiryType}] ${subject.trim()}`;
    const fullBody = [
      `الاسم: ${name.trim()}`,
      `البريد الإلكتروني للرد: ${email.trim()}`,
      `نوع المراسلة: ${inquiryType}`,
      '',
      message.trim(),
    ].join('\n');

    const href = `mailto:${encodeURIComponent(contactEmail)}?subject=${encodeURIComponent(
      fullSubject
    )}&body=${encodeURIComponent(fullBody)}`;

    setPreparedMailto({ href, text: `إلى: ${contactEmail}\nالموضوع: ${fullSubject}\n\n${fullBody}` });
  };

  const handleCopyMessage = async () => {
    if (!preparedMailto) return;
    try {
      await navigator.clipboard.writeText(preparedMailto.text);
      toast('تم نسخ نص الرسالة جاهزاً للإرسال.', 'success');
    } catch {
      toast('تعذّر نسخ نص الرسالة.', 'error');
    }
  };

  const focusChannel = (type: InquiryType) => {
    setInquiryType(type);
    setPreparedMailto(null);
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

      {/* Contact Form (honest mailto bridge — zero fake success) */}
      <section id="contact-form" className="ios-card-lg p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h2 className="text-2xl font-bold text-ink">نموذج المراسلة</h2>
          <p className="text-sm text-ink-secondary leading-relaxed">
            اكتب رسالتك هنا وسيتم التحقق من صحتها وتجهيزها للإرسال المباشر إلى بريد المجلة الرسمي.
          </p>
        </div>

        {/* Honest technical status notice */}
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-relaxed">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <p>
            آلية الإرسال التلقائي المباشر عبر الخادم غير مفعّلة حالياً (دون إنشاء جداول جديدة أو ربط مزوّد بريد خارجي). بعد التحقق من صحة رسالتك يمكنك إرسالها فوراً عبر تطبيق البريد الإلكتروني لديك أو نسخها وإرسالها إلى{' '}
            <a href={`mailto:${contactEmail}`} dir="ltr" className="font-semibold underline">
              {contactEmail}
            </a>
            .
          </p>
        </div>

        <form onSubmit={handlePrepareMessage} noValidate className="space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="contact-name" className="text-xs font-semibold text-ink-secondary">
                الاسم الكامل *
              </label>
              <input
                id="contact-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) setErrors((p) => ({ ...p, name: '' }));
                }}
                placeholder="اكتب اسمك الكامل"
                className="w-full min-h-[46px] px-4 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
              {errors.name && <p className="text-xs text-red-600 dark:text-red-400">{errors.name}</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="contact-email" className="text-xs font-semibold text-ink-secondary">
                البريد الإلكتروني *
              </label>
              <input
                id="contact-email"
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors((p) => ({ ...p, email: '' }));
                }}
                placeholder="name@example.com"
                className="w-full min-h-[46px] px-4 rounded-xl bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
              />
              {errors.email && <p className="text-xs text-red-600 dark:text-red-400">{errors.email}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-ink-secondary block">نوع المراسلة</span>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-surface-subtle">
              {(['استفسار', 'اقتراح', 'شكوى', 'مراسلة تحريرية'] as InquiryType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setInquiryType(t)}
                  className={`ios-tap px-4 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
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
              type="text"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                if (errors.subject) setErrors((p) => ({ ...p, subject: '' }));
              }}
              placeholder="مثال: استفسار حول نشر مقال ثقافي"
              className="w-full min-h-[46px] px-4 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
            />
            {errors.subject && <p className="text-xs text-red-600 dark:text-red-400">{errors.subject}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="contact-message" className="text-xs font-semibold text-ink-secondary">
              نص الرسالة *
            </label>
            <textarea
              id="contact-message"
              rows={5}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (errors.message) setErrors((p) => ({ ...p, message: '' }));
              }}
              placeholder="اكتب رسالتك بوضوح..."
              className="w-full p-4 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed outline-none focus:border-accent"
            />
            {errors.message && <p className="text-xs text-red-600 dark:text-red-400">{errors.message}</p>}
          </div>

          <button
            type="submit"
            className="ios-tap min-h-[46px] px-7 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Mail className="w-4 h-4" />
            <span>تجهيز الرسالة للإرسال عبر البريد</span>
          </button>
        </form>

        {/* Honest prepared email handoff panel */}
        {preparedMailto && (
          <div className="p-5 sm:p-6 rounded-2xl bg-accent-soft/60 border border-accent/25 space-y-4 animate-soft-enter">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-ink">
                رسالتك جاهزة — لم تُرسل تلقائياً بعد
              </h3>
              <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                اضغط على زر «إرسال عبر تطبيق البريد» أدناه لإكمال الإرسال إلى{' '}
                <span dir="ltr" className="font-semibold text-ink">{contactEmail}</span>
                ، أو انسخ نص الرسالة لإرسالها من بريدك يدوياً.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <a
                href={preparedMailto.href}
                className="ios-tap min-h-[44px] px-6 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                <ExternalLink className="w-4 h-4" />
                <span>إرسال عبر تطبيق البريد</span>
              </a>
              <button
                type="button"
                onClick={handleCopyMessage}
                className="ios-tap min-h-[44px] px-5 rounded-full bg-surface hairline text-sm font-medium text-ink inline-flex items-center gap-2 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                <span>نسخ نص الرسالة</span>
              </button>
            </div>
          </div>
        )}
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
