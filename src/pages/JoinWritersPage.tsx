import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { submitWriterApplication } from '../services/interactionService';
import { applyPageSeo, buildBreadcrumbSchema, SITE_ORIGIN } from '../lib/seo';

export function JoinWritersPage() {
  const { user } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [specialty, setSpecialty] = useState('الأدب والنقد');
  const [bio, setBio] = useState('');
  const [writingSamples, setWritingSamples] = useState('');
  const [portfolioLinks, setPortfolioLinks] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const desc = 'قدّم طلب انضمام للمساهمة في الكتابة الثقافية والفكرية والأدبية في مجلة المساحة.';
    applyPageSeo({
      title: 'انضم إلى كتّاب المساحة | المساحة',
      description: desc,
      path: '/join',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: 'انضم إلى كتّاب المساحة',
          description: desc,
          url: `${SITE_ORIGIN}/join`,
          inLanguage: 'ar',
        },
        buildBreadcrumbSchema([
          { name: 'الرئيسية', path: '/' },
          { name: 'انضم إلى كتّابنا', path: '/join' },
        ]),
      ],
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isSupabaseConfigured) {
      setError('لإرسال الطلبات وحفظها فعلياً، اربط قاعدة بيانات Supabase عبر متغيرات البيئة (راجع SETUP.md).');
      return;
    }
    if (fullName.trim().length < 2 || bio.trim().length < 20 || writingSamples.trim().length < 40) {
      setError('يرجى استيفاء جميع الحقول المطلوبة بتفصيل كافٍ للمراجعة التحريرية.');
      return;
    }
    setBusy(true);
    try {
      await submitWriterApplication({
        applicantUserId: user?.id ?? null,
        fullName,
        email,
        specialty,
        bio,
        writingSamples,
        portfolioLinks,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر إرسال الطلب حالياً.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 animate-soft-enter">
      <header className="space-y-4 pb-8 hairline-b">
        <p className="text-xs text-accent font-medium">دعوة مفتوحة</p>
        <h1 className="font-display text-4xl sm:text-5xl font-bold text-ink">انضم إلى كتّاب المساحة</h1>
        <p className="text-base text-ink-secondary leading-relaxed">
          ترحّب المساحة بالأقلام الجادة في الأدب والشعر والفلسفة والسينما والفنون والتاريخ والعلوم والتحقيقات. تُراجع جميع الطلبات من قِبل هيئة التحرير ولا تُمنح صلاحية الكتابة أو النشر إلا بعد الموافقة الرسمية.
        </p>
      </header>

      {done ? (
        <div className="ios-card-lg p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center mx-auto">
            <Check className="w-6 h-6" />
          </div>
          <h2 className="text-2xl font-bold text-ink">تم استلام طلبك بنجاح</h2>
          <p className="text-sm text-ink-secondary leading-relaxed max-w-md mx-auto">
            حُفظ طلبك في نظام هيئة التحرير للمراجعة. سنتواصل معك عبر البريد الإلكتروني عند اتخاذ القرار.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="ios-card-lg p-6 sm:p-8 space-y-5">
          <div className="grid sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label htmlFor="jw-name" className="text-xs font-medium text-ink-secondary">الاسم الكامل *</label>
              <input id="jw-name" type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full min-h-[44px] px-3.5 rounded-lg bg-canvas hairline text-sm text-ink outline-none focus:border-accent" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="jw-email" className="text-xs font-medium text-ink-secondary">البريد الإلكتروني *</label>
              <input id="jw-email" type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full min-h-[44px] px-3.5 rounded-lg bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent" />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="jw-spec" className="text-xs font-medium text-ink-secondary">التخصص أو المجال الأساسي *</label>
            <select id="jw-spec" value={specialty} onChange={(e) => setSpecialty(e.target.value)} className="w-full min-h-[44px] px-3.5 rounded-lg bg-canvas hairline text-sm text-ink outline-none focus:border-accent">
              {['الأدب والنقد', 'الشعر', 'الرواية والقصة', 'الفكر والفلسفة', 'الثقافة والفنون', 'السياسة والشؤون العامة', 'التاريخ والحضارة', 'السينما والمسرح', 'العلوم والتكنولوجيا', 'التحقيقات والدراسات'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="jw-bio" className="text-xs font-medium text-ink-secondary">نبذة عن الكاتب *</label>
            <textarea id="jw-bio" rows={4} required value={bio} onChange={(e) => setBio(e.target.value)} placeholder="عرّفنا باهتماماتك المعرفية وتجربتك في الكتابة..." className="w-full p-3.5 rounded-lg bg-canvas hairline text-sm text-ink outline-none focus:border-accent" />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="jw-samples" className="text-xs font-medium text-ink-secondary">نماذج من كتاباتك *</label>
            <textarea id="jw-samples" rows={6} required value={writingSamples} onChange={(e) => setWritingSamples(e.target.value)} placeholder="أضف مقتطفاً أو نصاً قصيراً يمثّل أسلوبك..." className="w-full p-3.5 rounded-lg bg-canvas hairline text-sm text-ink outline-none focus:border-accent" />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="jw-links" className="text-xs font-medium text-ink-secondary">روابط أعمال سابقة (اختياري)</label>
            <input id="jw-links" type="text" dir="ltr" value={portfolioLinks} onChange={(e) => setPortfolioLinks(e.target.value)} placeholder="https://..." className="w-full min-h-[44px] px-3.5 rounded-lg bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent" />
          </div>

          {error && <p className="text-xs text-red-700 dark:text-red-400 leading-relaxed">{error}</p>}

          <button type="submit" disabled={busy} className="ios-tap px-7 py-3 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-60">
            {busy ? 'جارٍ إرسال الطلب...' : 'إرسال طلب الانضمام'}
          </button>
        </form>
      )}
    </div>
  );
}
