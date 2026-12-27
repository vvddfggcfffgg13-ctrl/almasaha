import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { normalizeEmailInput, useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { applyPageSeo } from '../lib/seo';
import { normalizeUsername, sanitizeInternalRedirect, validateUsername } from '../lib/username';

type AuthMode = 'signin' | 'signup' | 'reset' | 'update_password';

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
    return 'لم يتم تأكيد البريد الإلكتروني بعد. تحقق من صندوق الوارد أو الرسائل غير المرغوب فيها قبل ربط هوية أخرى أو تسجيل الدخول.';
  }
  if (lower.includes('identity_already_exists') || lower.includes('identity is already linked')) {
    return 'هوية Google هذه مرتبطة بالفعل بحساب آخر. يرجى تسجيل الدخول بالحساب المرتبط لتجنّب إنشاء حساب مكرر.';
  }
  if (lower.includes('manual linking is disabled')) {
    return 'إعداد ربط الهويات يحتاج مراجعة من لوحة Supabase. يعتمد الموقع على الربط التلقائي الرسمي للبريد الإلكتروني الموثّق.';
  }
  if (lower.includes('multiple accounts')) {
    return 'يوجد أكثر من حساب بنفس البريد الإلكتروني في قاعدة البيانات. لن يتم الدمج تلقائياً؛ يرجى الدخول بحسابك الأصلي أو التواصل مع الإدارة.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'تسجيل الدخول عبر Google غير مفعّل حالياً في إعدادات Supabase Auth.';
  }
  if (
    lower.includes('unable to validate email address') ||
    lower.includes('invalid email') ||
    (lower.includes('email address') && lower.includes('invalid'))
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
  const {
    user,
    authCallbackError,
    isPasswordRecovery,
    signIn,
    signUp,
    signInWithGoogle,
    resetPassword,
    updatePassword,
    clearAuthCallbackError,
    clearPasswordRecovery,
  } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialModeParam = searchParams.get('mode');
  const redirectTarget = sanitizeInternalRedirect(searchParams.get('redirect'), '/profile');

  const [mode, setMode] = useState<AuthMode>(
    initialModeParam === 'signup' ? 'signup' : 'signin'
  );
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    applyPageSeo({
      title: 'تسجيل الدخول | المساحة',
      path: '/auth',
      noindex: true,
    });
  }, []);

  useEffect(() => {
    if (isPasswordRecovery) {
      setMode('update_password');
      setError('');
      setMessage('أدخل كلمة المرور الجديدة لتعيينها على حسابك الحالي دون تغيير معرّف الحساب أو أدوارك.');
      return;
    }
    if (user && mode !== 'update_password') {
      navigate(redirectTarget, { replace: true });
    }
  }, [user, isPasswordRecovery, mode, navigate, redirectTarget]);

  useEffect(() => {
    if (authCallbackError) {
      setError(authCallbackError);
      clearAuthCallbackError();
    }
  }, [authCallbackError, clearAuthCallbackError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || googleBusy) return;
    setError('');
    setMessage('');

    if (!isSupabaseConfigured) {
      setError('أضف متغيرات Supabase (VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY) لتفعيل تسجيل الدخول الفعلي.');
      return;
    }

    if (mode === 'update_password') {
      if (password.length < 8) {
        setError('كلمة المرور الجديدة يجب أن تتكون من 8 أحرف على الأقل.');
        return;
      }
      setBusy(true);
      try {
        await updatePassword(password);
        toast('تم تحديث كلمة المرور بنجاح على حسابك الحالي.', 'success');
        setPassword('');
        navigate('/profile');
      } catch (err) {
        setError(formatAuthError(err));
      } finally {
        setBusy(false);
      }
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
      const { username: cleanedUsername, error: usernameError } = validateUsername(username, {
        required: true,
      });
      if (cleanedUsername !== username) {
        setUsername(cleanedUsername);
      }
      if (usernameError) {
        setError(usernameError);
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
        navigate(redirectTarget, { replace: true });
      } else if (mode === 'signup') {
        const outcome = await signUp(normalizedEmail, password, fullName, username);
        if (outcome.status === 'already_registered') {
          setError(
            'هذا البريد الإلكتروني مسجّل بالفعل (عبر البريد وكلمة المرور أو عبر Google). حفاظاً على حسابك وأدوارك وعدم إنشاء حساب مكرر، سجّل الدخول مباشرة عبر Google أو استخدم «نسيت كلمة المرور؟» لتعيين كلمة مرور للحساب نفسه.'
          );
          setMode('signin');
        } else if (outcome.status === 'signed_in') {
          toast(
            outcome.usernameWarning ||
              'تم إنشاء الحساب وتسجيل الدخول. يُفضّل تفعيل تأكيد البريد من إعدادات Supabase لحماية الحساب.',
            'info'
          );
          navigate(redirectTarget, { replace: true });
        } else {
          setMessage(
            'تم إرسال رابط تأكيد إلى بريدك الإلكتروني. يجب تأكيد البريد أولاً قبل استخدام الحساب أو ربط هوية Google بأمان.'
          );
        }
      } else {
        await resetPassword(normalizedEmail);
        setMessage('أُرسل رابط تعيين/استعادة كلمة المرور إلى بريدك الإلكتروني. استخدمه لإضافة كلمة مرور إلى حسابك الحالي نفسه.');
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    if (busy || googleBusy) return;
    setError('');
    setMessage('');
    if (!isSupabaseConfigured) {
      setError('اربط Supabase وفعّل مزود Google OAuth أولاً.');
      return;
    }
    setGoogleBusy(true);
    try {
      await signInWithGoogle(redirectTarget);
    } catch (err) {
      setError(formatAuthError(err));
      setGoogleBusy(false);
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
              : mode === 'update_password'
              ? 'تعيين كلمة مرور جديدة'
              : 'استعادة كلمة المرور'}
          </h1>
          <p className="text-xs text-ink-muted leading-relaxed">
            {mode === 'signin'
              ? 'ادخل لإدارة مكتبتك والتعليق ومتابعة الكتّاب.'
              : mode === 'signup'
              ? 'انضم إلى مجتمع قرّاء مجلة المساحة. إذا سجّلت سابقاً عبر Google فاستخدم «دخول» أو «نسيت كلمة المرور؟» للحفاظ على حسابك نفسه.'
              : mode === 'update_password'
              ? 'ستُحفظ كلمة المرور على حسابك الأصلي نفسه مع بقاء صلاحياتك وبياناتك كما هي.'
              : 'أدخل بريدك الإلكتروني لتعيين أو إعادة تعيين كلمة المرور لحسابك.'}
          </p>
        </div>

        {/* Segmented Control */}
        {mode !== 'update_password' && (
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
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {mode === 'signup' && (
            <>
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
              <div className="space-y-1.5">
                <label htmlFor="auth-username" className="text-xs font-medium text-ink-muted">
                  اسم المستخدم
                </label>
                <input
                  id="auth-username"
                  name="username"
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  onBlur={() => {
                    const cleaned = normalizeUsername(username);
                    if (cleaned !== username) setUsername(cleaned);
                  }}
                  required
                  minLength={3}
                  maxLength={32}
                  placeholder="example_writer"
                  className="w-full min-h-[44px] px-4 rounded-xl bg-canvas hairline text-sm text-ink text-right [unicode-bidi:isolate] outline-none focus:border-accent"
                />
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  من 3 إلى 32 حرفاً إنجليزياً أو أرقاماً أو (_ . -) بدون مسافات.
                </p>
              </div>
            </>
          )}

          {mode !== 'update_password' && (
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
          )}

          {mode !== 'reset' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="text-xs font-medium text-ink-muted">
                {mode === 'update_password' ? 'كلمة المرور الجديدة' : 'كلمة المرور'}
              </label>
              <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={
                  mode === 'signup' || mode === 'update_password'
                    ? 'new-password'
                    : 'current-password'
                }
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

          {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400 leading-relaxed">{error}</p>}
          {message && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">{message}</p>}

          <button
            type="submit"
            disabled={busy || googleBusy}
            className="ios-tap w-full min-h-[46px] rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {busy
              ? 'جارٍ التنفيذ...'
              : mode === 'signin'
              ? 'تسجيل الدخول'
              : mode === 'signup'
              ? 'إنشاء الحساب'
              : mode === 'update_password'
              ? 'حفظ كلمة المرور الجديدة'
              : 'إرسال رابط الاستعادة'}
          </button>
        </form>

        {mode !== 'reset' && mode !== 'update_password' && (
          <button
            type="button"
            disabled={busy || googleBusy}
            onClick={handleGoogle}
            className="ios-tap w-full min-h-[44px] rounded-full bg-surface-subtle hover:bg-line text-ink text-sm font-medium cursor-pointer disabled:opacity-60"
          >
            {googleBusy ? 'جارٍ التحويل إلى Google...' : 'المتابعة عبر Google'}
          </button>
        )}

        <div className="text-center text-xs text-ink-muted">
          {mode === 'signin' ? (
            <button type="button" onClick={() => { setMode('reset'); setError(''); setMessage(''); }} className="hover:text-accent cursor-pointer">
              نسيت كلمة المرور؟ أو أضف كلمة مرور لحساب Google
            </button>
          ) : mode === 'reset' ? (
            <button type="button" onClick={() => { setMode('signin'); setError(''); setMessage(''); }} className="hover:text-accent cursor-pointer">
              العودة إلى تسجيل الدخول
            </button>
          ) : mode === 'update_password' ? (
            <button
              type="button"
              onClick={() => {
                clearPasswordRecovery();
                navigate('/profile');
              }}
              className="hover:text-accent cursor-pointer"
            >
              تخطي والانتقال إلى الملف الشخصي
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
