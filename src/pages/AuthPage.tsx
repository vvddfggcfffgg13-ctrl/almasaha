import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { updateDocumentSeo } from '../lib/utils';

type AuthMode = 'signin' | 'signup' | 'reset';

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
    updateDocumentSeo('تسجيل الدخول | المساحة');
    if (user) navigate('/profile');
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');

    if (!isSupabaseConfigured) {
      setError(
        'لم يتم ضبط متغيرات Supabase (VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY) بعد. راجع ملف SETUP.md لتفعيل تسجيل الدخول والحسابات الحقيقية.'
      );
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
        toast('أهلاً بعودتك إلى المساحة.', 'success');
        navigate('/profile');
      } else if (mode === 'signup') {
        if (fullName.trim().length < 2) {
          throw new Error('يرجى إدخال اسمك الكامل.');
        }
        if (password.length < 8) {
          throw new Error('كلمة المرور يجب أن تتكون من 8 أحرف على الأقل.');
        }
        await signUp(email, password, fullName);
        setMessage('تم إنشاء الحساب! تحقق من بريدك الإلكتروني لتأكيد الحساب إذا كان التأكيد مفعلاً في Supabase.');
      } else {
        await resetPassword(email);
        setMessage('تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر إتمام العملية. تحقق من بياناتك.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    if (!isSupabaseConfigured) {
      setError('اربط Supabase وفعّل مزود Google OAuth أولاً (راجع SETUP.md).');
      return;
    }
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر الدخول عبر Google.');
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16 animate-soft-enter">
      <div className="p-8 sm:p-10 rounded-xl bg-surface hairline space-y-6">
        <div className="text-center space-y-2">
          <h1 className="font-display text-3xl font-bold text-ink">
            {mode === 'signin'
              ? 'تسجيل الدخول إلى المساحة'
              : mode === 'signup'
              ? 'إنشاء حساب قارئ جديد'
              : 'استعادة كلمة المرور'}
          </h1>
          <p className="text-xs text-ink-muted leading-relaxed">
            {mode === 'signin'
              ? 'ادخل للتعليق وحفظ المواد ومتابعة الكتّاب وإدارة مكتبتك الخاصة.'
              : mode === 'signup'
              ? 'ابدأ رحلتك القرائية في مجلة المساحة مجاناً.'
              : 'أدخل بريدك الإلكتروني لإرسال رابط إعادة التعيين.'}
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="p-4 rounded-lg bg-surface-subtle hairline text-xs text-ink-secondary leading-relaxed">
            المصادقة مرتبطة حصرياً بـ <strong>Supabase Auth</strong>. أضف مفاتيح المشروع في <code>.env</code> لتفعيل تسجيل الدخول الفعلي.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-name" className="text-xs font-medium text-ink-secondary">
                الاسم الكامل
              </label>
              <input
                id="auth-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full min-h-[44px] px-3.5 rounded-lg bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="text-xs font-medium text-ink-secondary">
              البريد الإلكتروني
            </label>
            <input
              id="auth-email"
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="name@example.com"
              className="w-full min-h-[44px] px-3.5 rounded-lg bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
            />
          </div>

          {mode !== 'reset' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="text-xs font-medium text-ink-secondary">
                كلمة المرور
              </label>
              <input
                id="auth-password"
                type="password"
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                className="w-full min-h-[44px] px-3.5 rounded-lg bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
              />
            </div>
          )}

          {error && <p className="text-xs text-red-700 dark:text-red-400 leading-relaxed">{error}</p>}
          {message && <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">{message}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-lg bg-accent hover:bg-accent-hover text-white dark:text-[#0E0F12] text-sm font-medium cursor-pointer disabled:opacity-60"
          >
            {busy
              ? 'جارٍ التنفيذ...'
              : mode === 'signin'
              ? 'دخول'
              : mode === 'signup'
              ? 'إنشاء الحساب'
              : 'إرسال رابط الاستعادة'}
          </button>
        </form>

        {mode !== 'reset' && (
          <div className="space-y-4">
            <div className="relative text-center text-xs text-ink-muted">
              <span className="px-3 bg-surface relative z-10">أو</span>
              <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
            </div>
            <button
              type="button"
              onClick={handleGoogle}
              className="w-full min-h-[44px] rounded-lg bg-surface-subtle hover:bg-line text-ink text-sm font-medium cursor-pointer transition-colors"
            >
              المتابعة عبر حساب Google
            </button>
          </div>
        )}

        <div className="pt-4 hairline-t flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          {mode === 'signin' ? (
            <>
              <button type="button" onClick={() => setMode('signup')} className="hover:text-ink cursor-pointer">
                ليس لديك حساب؟ أنشئ حساباً
              </button>
              <button type="button" onClick={() => setMode('reset')} className="hover:text-ink cursor-pointer">
                نسيت كلمة المرور؟
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setMode('signin')} className="hover:text-ink cursor-pointer">
              العودة إلى تسجيل الدخول
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
