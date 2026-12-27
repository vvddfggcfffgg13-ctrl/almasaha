import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { applyPageSeo } from '../lib/seo';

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

    setBusy(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
        toast('أهلاً بعودتك إلى المساحة.', 'success');
        navigate('/profile');
      } else if (mode === 'signup') {
        if (fullName.trim().length < 2) throw new Error('يرجى إدخال اسمك الكامل.');
        if (password.length < 8) throw new Error('كلمة المرور يجب أن تتكون من 8 أحرف على الأقل.');
        await signUp(email, password, fullName);
        setMessage('تم إنشاء الحساب! تحقق من بريدك الإلكتروني لتأكيد التسجيل.');
      } else {
        await resetPassword(email);
        setMessage('أُرسل رابط استعادة كلمة المرور إلى بريدك الإلكتروني.');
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
      setError('اربط Supabase وفعّل مزود Google OAuth أولاً.');
      return;
    }
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر الدخول عبر Google.');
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

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-name" className="text-xs font-medium text-ink-muted">الاسم الكامل</label>
              <input
                id="auth-name"
                type="text"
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
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="name@example.com"
              className="w-full min-h-[44px] px-4 rounded-xl bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
            />
          </div>

          {mode !== 'reset' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="text-xs font-medium text-ink-muted">كلمة المرور</label>
              <input
                id="auth-password"
                type="password"
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                className="w-full min-h-[44px] px-4 rounded-xl bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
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
            <button type="button" onClick={() => setMode('reset')} className="hover:text-accent cursor-pointer">
              نسيت كلمة المرور؟
            </button>
          ) : mode === 'reset' ? (
            <button type="button" onClick={() => setMode('signin')} className="hover:text-accent cursor-pointer">
              العودة إلى تسجيل الدخول
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
