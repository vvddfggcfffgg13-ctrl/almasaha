import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { normalizeEmailInput, useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { applyPageSeo } from '../lib/seo';

type AuthMode = 'signin' | 'signup' | 'reset';

function validateEmail(raw: string): { email: string; error: string | null } {
  const email = normalizeEmailInput(raw);
  if (!email) {
    return { email, error: 'يرجى إدخال البريد الإلكتروني.' };
  }
  if (/\s/.test(email)) {
    return { email, error: 'البريد الإلكتروني يجب ألا يحتوي على مسافات.' };
  }
  if (email.length > 254) {
    return { email, error: 'عنوان البريد الإلكتروني أطول من الحد المسموح به.' };
  }
  const parts = email.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { email, error: 'يرجى إدخال بريد إلكتروني صحيح (مثال: name@example.com).' };
  }
  const [local, domain] = parts;
  if (local.length > 64) {
    return { email, error: 'الجزء الذي يسبق علامة @ أطول من الحد المسموح به.' };
  }
  if (/[،؛؟]/.test(domain)) {
    return {
      email,
      error: 'نطاق البريد الإلكتروني يحتوي على علامة ترقيم غير صالحة. استخدم النقطة الإنجليزية (.) بدلاً من الفاصلة.',
    };
  }
  const labels = domain.split('.');
  const tld = labels[labels.length - 1] ?? '';
  if (
    labels.length < 2 ||
    domain.startsWith('.') ||
    domain.endsWith('.') ||
    domain.includes('..') ||
    labels.some((label) => !label) ||
    tld.length < 2
  ) {
    return {
      email,
      error: 'تأكد من صحة نطاق البريد الإلكتروني (مثال: name@example.com).',
    };
  }
  return { email, error: null };
}

function formatAuthError(err: unknown): string {
  if (!(err instanceof Error)) {
    return 'تعذّر إتمام العملية. تحقق من بياناتك وحاول مرة أخرى.';
  }
  const raw = err.message.trim();
  const lower = raw.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (
    lower.includes('user already registered') ||
    lower.includes('already been registered')
  ) {
    return 'هذا البريد الإلكتروني مسجّل بالفعل. يمكنك تسجيل الدخول أو استعادة كلمة المرور.';
  }
  if (lower.includes('email not confirmed')) {
    return 'لم يتم تأكيد البريد الإلكتروني بعد. تحقق من صندوق الوارد أو الرسائل غير المرغوب فيها.';
  }
  if (
    lower.includes('unable to validate email address') ||
    lower.includes('invalid email') ||
    lower.includes('email address') && lower.includes('invalid')
  ) {
    return `صيغة البريد الإلكتروني غير صالحة لدى خادم المصادقة (${raw}).`;
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return `كلمة المرور لا تستوفي شروط الأمان المطلوبة (${raw}).`;
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('for security purposes')
  ) {
    return `تم تجاوز عدد المحاولات المسموح به مؤقتاً. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى (${raw}).`;
  }
  if (lower.includes('signup is disabled') || lower.includes('signups not allowed')) {
    return 'إنشاء الحسابات الجديدة معطّل حالياً في إعدادات المصادقة.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'تعذّر الاتصال بخادم المصادقة. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.';
  }
  return raw || 'تعذّر إتمام العملية. تحقق من بياناتك وحاول مرة أخرى.';
}

export function AuthPage() {
  const { user, signIn, signUp, signInWithGoogle, resetPassword } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    applyPageSeo({
      title: 'تسجيل الدخول | المساحة',
      path: '/auth',
      noindex: true,
    });
    if (user) navigate('/profile');
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');

    if (!isSupabaseConfigured) {
      setError('أضف متغيرات Supabase (VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY) لتفعيل تسجيل الدخول الفعلي.');
      return;
    }

    const { email: normalizedEmail, error: emailError } = validateEmail(email);
    if (normalizedEmail !== email) {
      setEmail(normalizedEmail);
    }
    if (emailError) {
      setError(emailError);
      return;
    }

    if (mode === 'signin' && !password) {
      setError('يرجى إدخال كلمة المرور.');
      return;
    }
    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        setError('يرجى إدخال اسمك الكامل (حرفان على الأقل).');
        return;
      }
      if (password.length < 8) {
        setError('كلمة المرور يجب أن تتكون من 8 أحرف على الأقل.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        await signIn(normalizedEmail, password);
        toast('أهلاً بعودتك إلى المساحة.', 'success');
        navigate('/profile');
      } else if (mode === 'signup') {
        await signUp(normalizedEmail, password, fullName);
        setMessage('تم إنشاء الحساب! تحقق من بريدك الإلكتروني لتأكيد التسجيل.');
      } else {
        await resetPassword(normalizedEmail);
        setMessage('أُرسل رابط استعادة كلمة المرور إلى بريدك الإلكتروني.');
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    if (!isSupabaseConfigured) {
      setError('اربط Supabase وفعّل مزود Google OAuth أولاً.');
      return;
    }
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(formatAuthError(err));
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12 sm:py-16 animate-soft-enter">
      <div className="ios-card-lg p-7 sm:p-9 space-y-6">
        <div className="text-center space-y-1.5">
          <p className="text-xs font-semibold text-accent">المساحة</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">
            {mode === 'signin'
              ? 'تسجيل الدخول'
              : mode === 'signup'
              ? 'إنشاء حساب جديد'
              : 'استعادة كلمة المرور'}
          </h1>
          <p className="text-xs text-ink-muted leading-relaxed">
            {mode === 'signin'
              ? 'ادخل لإدارة مكتبتك والتعليق ومتابعة الكتّاب.'
              : mode === 'signup'
              ? 'انضم إلى مجتمع قرّاء مجلة المساحة.'
              : 'أدخل بريدك الإلكتروني لإعادة تعيين كلمة المرور.'}
          </p>
        </div>

        {/* Segmented Control */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-subtle">
          <button
            type="button"
            onClick={() => { setMode('signin'); setError(''); setMessage(''); }}
            className={`ios-tap py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'signin' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
            }`}
          >
            دخول
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(''); setMessage(''); }}
            className={`ios-tap py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'signup' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
            }`}
          >
            حساب جديد
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-name" className="text-xs font-medium text-ink-muted">الاسم الكامل</label>
              <input
                id="auth-name"
                name="fullName"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full min-h-[44px] px-4 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="text-xs font-medium text-ink-muted">البريد الإلكتروني</label>
            <input
              id="auth-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => {
                const cleaned = normalizeEmailInput(email);
                if (cleaned !== email) setEmail(cleaned);
              }}
              required
              placeholder="name@example.com"
              className="w-full min-h-[44px] px-4 rounded-xl bg-canvas hairline text-sm text-ink text-right [unicode-bidi:isolate] outline-none focus:border-accent"
            />
          </div>

          {mode !== 'reset' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="text-xs font-medium text-ink-muted">كلمة المرور</label>
              <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                className="w-full min-h-[44px] px-4 rounded-xl bg-canvas hairline text-sm text-ink text-right [unicode-bidi:isolate] outline-none focus:border-accent"
              />
            </div>
          )}

          {error && <p className="text-xs text-red-700 dark:text-red-400 leading-relaxed">{error}</p>}
          {message && <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">{message}</p>}

          <button
            type="submit"
            disabled={busy}
            className="ios-tap w-full min-h-[46px] rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {busy
              ? 'جارٍ التنفيذ...'
              : mode === 'signin'
              ? 'تسجيل الدخول'
              : mode === 'signup'
              ? 'إنشاء الحساب'
              : 'إرسال رابط الاستعادة'}
          </button>
        </form>

        {mode !== 'reset' && (
          <button
            type="button"
            onClick={handleGoogle}
            className="ios-tap w-full min-h-[44px] rounded-full bg-surface-subtle hover:bg-line text-ink text-sm font-medium cursor-pointer"
          >
            المتابعة عبر Google
          </button>
        )}

        <div className="text-center text-xs text-ink-muted">
          {mode === 'signin' ? (
            <button type="button" onClick={() => { setMode('reset'); setError(''); setMessage(''); }} className="hover:text-accent cursor-pointer">
              نسيت كلمة المرور؟
            </button>
          ) : mode === 'reset' ? (
            <button type="button" onClick={() => { setMode('signin'); setError(''); setMessage(''); }} className="hover:text-accent cursor-pointer">
              العودة إلى تسجيل الدخول
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
