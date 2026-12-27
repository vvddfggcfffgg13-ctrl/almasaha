import React, { useState } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { formatSupabaseError, isSupabaseConfigured } from '../../lib/supabase';
import { subscribeNewsletter } from '../../services/interactionService';

export function NewsletterForm({ compact = false }: { compact?: boolean }) {
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleaned)) {
      setStatus('error');
      setMessage('يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }
    if (!isSupabaseConfigured) {
      setStatus('error');
      setMessage('لتفعيل الاشتراك الفعلي في النشرة البريدية، اربط متغيرات Supabase أولاً (راجع SETUP.md).');
      return;
    }

    setStatus('submitting');
    setMessage('');
    try {
      await subscribeNewsletter(cleaned, { websiteHp: honeypot });
      setStatus('success');
      setMessage('إذا لم يكن بريدك مسجلاً مسبقاً، فقد أُضيف إلى قائمة نشرة المساحة بنجاح.');
      setEmail('');
    } catch (err) {
      setStatus('error');
      setMessage(formatSupabaseError(err, 'تعذّر إتمام الاشتراك حالياً.'));
    }
  };

  return (
    <form onSubmit={handleSubmit} className={compact ? 'w-full' : 'w-full max-w-lg'} noValidate>
      <div className="sr-only" aria-hidden="true">
        <label htmlFor="newsletter-website">لا تملأ هذا الحقل</label>
        <input
          id="newsletter-website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>
      <div className="flex flex-col sm:flex-row gap-3">
        <label htmlFor="newsletter-email" className="sr-only">
          البريد الإلكتروني
        </label>
        <input
          id="newsletter-email"
          type="email"
          dir="ltr"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (status !== 'idle') setStatus('idle');
          }}
          placeholder="name@example.com"
          className="flex-1 min-h-[46px] px-5 py-2.5 rounded-full bg-surface hairline text-ink placeholder:text-ink-muted text-sm text-right focus:border-accent outline-none transition-colors"
          required
        />
        <button
          type="submit"
          disabled={status === 'submitting'}
          className="ios-tap min-h-[46px] px-7 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white font-semibold text-sm whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
        >
          <span>{status === 'submitting' ? 'جارٍ التسجيل...' : 'اشترك في النشرة'}</span>
          {status === 'success' ? <Check className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
        </button>
      </div>
      {message && (
        <p
          className={`mt-2.5 text-xs leading-relaxed ${
            status === 'success'
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-red-700 dark:text-red-400'
          }`}
        >
          {message}
        </p>
      )}
    </form>
  );
}
