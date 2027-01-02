import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  Camera,
  Check,
  Copy,
  Droplets,
  LayoutDashboard,
  LogOut,
  Monitor,
  Moon,
  Pencil,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useSiteControl } from '../contexts/SiteControlContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, requireSupabase } from '../lib/supabase';
import { validateUsername } from '../lib/username';
import { uploadUserAvatar } from '../services/adminService';
import { canAccessAdmin, roleLabel } from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { resolveVerificationBadge } from '../lib/verification';
import { fetchVerificationBadges, type VerificationBadgeType } from '../services/platformService';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Article } from '../types/database';

export function ProfilePage() {
  const { showButton } = useSiteControl();
  const {
    user,
    profile,
    role,
    loading,
    roleLoading,
    roleError,
    authCallbackError,
    authProviders,
    isEmailVerified,
    clearAuthCallbackError,
    signOut,
    refreshProfile,
    unreadNotifications,
  } = useAuth();
  const { preference, setPreference } = useTheme();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [isEditing, setIsEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [copiedUid, setCopiedUid] = useState(false);
  const [explicitBadge, setExplicitBadge] = useState<VerificationBadgeType | null>(null);
  const [myPosts, setMyPosts] = useState<Array<Pick<Article, 'id' | 'slug' | 'title' | 'kind' | 'status' | 'poetry_type' | 'created_at'>>>([]);

  useEffect(() => {
    applyPageSeo({
      title: 'الملف الشخصي | المساحة',
      path: '/profile',
      noindex: true,
    });
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setExplicitBadge(null);
      setMyPosts([]);
      return;
    }
    let active = true;
    fetchVerificationBadges('profile', [user.id])
      .then((res) => {
        if (!active) return;
        const found = res.items.find((i) => i.target_id === user.id);
        setExplicitBadge(found?.badge_type || null);
      })
      .catch(() => {});
    if (isSupabaseConfigured && supabase) {
      supabase
        .from('articles')
        .select('id,slug,title,kind,status,poetry_type,created_at')
        .eq('created_by', user.id)
        .order('created_at', { ascending: false })
        .limit(20)
        .then(({ data, error }) => {
          if (!active || error || !Array.isArray(data)) return;
          setMyPosts(data as Array<Pick<Article, 'id' | 'slug' | 'title' | 'kind' | 'status' | 'poetry_type' | 'created_at'>>);
        });
    }
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (profile && !isEditing) {
      setFullName(profile.full_name || '');
      setUsername(profile.username || '');
      setBio(profile.bio || '');
    }
  }, [profile, isEditing]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6" aria-busy="true">
        <div className="ios-card-lg p-6 sm:p-8 flex flex-col sm:flex-row items-center sm:items-start gap-6">
          <div className="w-24 h-24 rounded-full bg-surface-subtle animate-pulse shrink-0" />
          <div className="flex-1 space-y-3 w-full">
            <div className="h-7 w-48 rounded-lg bg-surface-subtle animate-pulse mx-auto sm:mx-0" />
            <div className="h-3.5 w-24 rounded-md bg-surface-subtle animate-pulse mx-auto sm:mx-0" />
            <div className="h-4 w-64 rounded-md bg-surface-subtle animate-pulse mx-auto sm:mx-0" />
          </div>
        </div>
        <div className="ios-card-lg p-6 sm:p-7 space-y-4">
          <div className="h-5 w-40 rounded-md bg-surface-subtle animate-pulse" />
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="h-10 rounded-md bg-surface-subtle animate-pulse" />
            <div className="h-10 rounded-md bg-surface-subtle animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-20">
        <div className="ios-card-lg p-8 text-center space-y-5">
          <h1 className="text-2xl font-bold text-ink">حسابي</h1>
          {authCallbackError && (
            <div role="alert" className="p-3.5 rounded-xl bg-red-500/10 text-red-700 dark:text-red-400 text-xs leading-relaxed text-right">
              {authCallbackError}
            </div>
          )}
          <p className="text-sm text-ink-muted">سجّل دخولك للوصول إلى ملفك الشخصي ومكتبتك الخاصة.</p>
          <Link
            to="/auth"
            onClick={() => clearAuthCallbackError()}
            className="ios-tap inline-flex items-center justify-center min-h-[44px] w-full rounded-full bg-accent text-white text-sm font-medium"
          >
            تسجيل الدخول
          </Link>
        </div>
      </div>
    );
  }

  const startEditing = () => {
    setFullName(profile?.full_name || '');
    setUsername(profile?.username || '');
    setBio(profile?.bio || '');
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setFullName(profile?.full_name || '');
    setUsername(profile?.username || '');
    setBio(profile?.bio || '');
    setIsEditing(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const { username: cleanedUsername, error: usernameError } = validateUsername(username);
      if (usernameError) {
        throw new Error(usernameError);
      }
      if (fullName.trim().length < 2) {
        throw new Error('يرجى إدخال الاسم الكامل (حرفان على الأقل).');
      }
      const client = requireSupabase();
      const { error } = await client
        .from('profiles')
        .update({
          full_name: fullName.trim(),
          username: cleanedUsername || null,
          bio: bio.trim(),
        })
        .eq('id', user.id);
      if (error) {
        if (error.code === '23505') {
          throw new Error('اسم المستخدم هذا مستخدم بالفعل، اختر اسماً آخر.');
        }
        throw error;
      }
      await refreshProfile();
      setIsEditing(false);
      toast('تم حفظ تحديثات الملف الشخصي بنجاح.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ التعديلات.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingAvatar) return;

    setAvatarError('');
    setUploadingAvatar(true);
    try {
      const publicUrl = await uploadUserAvatar(file, user.id);
      const client = requireSupabase();
      const { error } = await client
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', user.id);
      if (error) throw new Error(`رُفعت الصورة لكن تعذّر تحديث الحساب: ${error.message}`);
      await refreshProfile();
      toast('تم تحديث الصورة الشخصية بنجاح.', 'success');
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر رفع الصورة الشخصية.');
      setAvatarError(msg);
      toast(msg, 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    toast('تم تسجيل الخروج.', 'info');
    navigate('/');
  };

  const displayName = profile?.full_name || fullName || 'عضو المساحة';
  const displayUsername = profile?.username || '';
  const displayBio = profile?.bio || '';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 animate-soft-enter">
      {/* iOS Profile Header Card (View Mode first) */}
      <section className="ios-card-lg p-6 sm:p-8 flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-right">
        <label className="relative w-24 h-24 rounded-full bg-surface-subtle hairline overflow-hidden flex items-center justify-center text-3xl font-bold text-ink shrink-0 cursor-pointer group">
          {profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            (displayName || user.email || 'ع').slice(0, 1)
          )}
          <span className="absolute inset-0 bg-black/45 text-white flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Camera className="w-5 h-5" />
            <span className="text-[10px] mt-1">{uploadingAvatar ? '...' : 'تغيير'}</span>
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={handleAvatarUpload}
            disabled={uploadingAvatar}
            className="sr-only"
          />
        </label>

        <div className="flex-1 space-y-2.5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <h1 className="text-2xl sm:text-3xl font-bold text-ink truncate">{displayName}</h1>
                <VerificationBadge
                  type={resolveVerificationBadge({
                    explicitBadge,
                    targetType: 'profile',
                    isFounder: role === 'founder',
                  })}
                  size="md"
                />
              </div>
              {displayUsername && (
                <p className="text-xs text-ink-muted font-mono mt-0.5" dir="ltr">
                  @{displayUsername}
                </p>
              )}
            </div>

            {!isEditing && (
              <button
                type="button"
                onClick={startEditing}
                className="ios-tap self-center sm:self-start inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-accent text-white text-xs font-semibold hover:bg-accent-hover cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>تعديل الملف الشخصي</span>
              </button>
            )}
          </div>

          <p className="editorial-kicker text-accent">
            {roleLoading ? (
              <span className="inline-block h-3.5 w-20 rounded bg-surface-subtle animate-pulse align-middle" />
            ) : (
              roleLabel(role)
            )}
          </p>

          {roleError && (
            <button
              type="button"
              onClick={() => refreshProfile()}
              className="text-[11px] text-amber-700 dark:text-amber-300 underline cursor-pointer"
            >
              تعذّر تحديث الدور من قاعدة البيانات — اضغط لإعادة المحاولة
            </button>
          )}

          {displayBio && !isEditing && (
            <p className="text-sm text-ink-secondary leading-relaxed pt-1 max-w-xl">
              {displayBio}
            </p>
          )}

          <p className="text-xs text-ink-muted" dir="ltr">{user.email}</p>

          {authCallbackError && (
            <div role="alert" className="p-3 rounded-xl bg-red-500/10 text-red-700 dark:text-red-400 text-xs leading-relaxed">
              {authCallbackError}
            </div>
          )}

          <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1.5 text-[11px] text-ink-muted">
            <span
              className={
                isEmailVerified
                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                  : 'text-amber-800 dark:text-amber-300 font-medium'
              }
            >
              {isEmailVerified ? 'البريد موثّق' : 'البريد غير موثّق'}
            </span>
            {authProviders.map((provider) => (
              <span key={provider} className="text-ink-secondary">
                <span className="ml-2 text-ink-muted/60">·</span>
                {provider === 'google'
                  ? 'مرتبط بـ Google'
                  : provider === 'email'
                  ? 'مرتبط بالبريد وكلمة المرور'
                  : provider}
              </span>
            ))}
            <span className="text-ink-muted/60">·</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(user.id);
                  setCopiedUid(true);
                  window.setTimeout(() => setCopiedUid(false), 1800);
                } catch {
                  toast('تعذّر نسخ معرّف الحساب.', 'error');
                }
              }}
              dir="ltr"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-subtle text-ink-muted hover:text-accent cursor-pointer font-mono"
              title="معرّف الحساب الدائم (auth.users.id)"
            >
              {copiedUid ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              <span>{user.id.slice(0, 13)}…</span>
            </button>
          </div>

          {isEditing && (
            <div className="pt-2 flex flex-wrap justify-center sm:justify-start gap-2">
              <label className="ios-tap inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent-soft text-accent text-xs font-semibold cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                <span>{uploadingAvatar ? 'جارٍ الرفع...' : 'تغيير الصورة الشخصية'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  onChange={handleAvatarUpload}
                  disabled={uploadingAvatar}
                  className="sr-only"
                />
              </label>
            </div>
          )}

          {avatarError && (
            <p className="text-xs text-red-700 dark:text-red-400 leading-relaxed pt-1">{avatarError}</p>
          )}
        </div>
      </section>

      {/* Edit Mode Form — shown ONLY after explicit click on "تعديل الملف الشخصي" */}
      {isEditing ? (
        <form onSubmit={handleSave} className="ios-card-lg p-6 sm:p-8 space-y-5 animate-soft-enter">
          <div className="flex items-center justify-between gap-2 pb-2 hairline-b">
            <h2 className="text-lg font-bold text-ink">تعديل بيانات الحساب</h2>
            <button
              type="button"
              onClick={cancelEditing}
              aria-label="إلغاء التعديل"
              className="ios-tap w-8 h-8 rounded-full bg-surface-subtle inline-flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="pf-name" className="text-xs font-medium text-ink-muted">الاسم الكامل</label>
              <input
                id="pf-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full min-h-[44px] px-4 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pf-user" className="text-xs font-medium text-ink-muted">اسم المستخدم</label>
              <input
                id="pf-user"
                type="text"
                dir="ltr"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="example_writer"
                className="w-full min-h-[44px] px-4 rounded-xl bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pf-bio" className="text-xs font-medium text-ink-muted">النبذة التعريفية</label>
            <textarea
              id="pf-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="اكتب نبذة مختصرة عنك واهتماماتك الثقافية..."
              className="w-full p-4 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={cancelEditing}
              disabled={saving}
              className="ios-tap px-5 min-h-[44px] rounded-full bg-surface-subtle text-xs font-semibold text-ink hover:bg-line cursor-pointer disabled:opacity-60"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="ios-tap px-6 min-h-[44px] rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-medium cursor-pointer disabled:opacity-60"
            >
              {saving ? 'جارٍ الحفظ...' : 'حفظ التغييرات'}
            </button>
          </div>
        </form>
      ) : (
        /* Read-only Account Summary Card */
        <section className="ios-card-lg p-6 sm:p-7 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 hairline-b">
            <h2 className="text-base font-bold text-ink">معلومات الملف الشخصي</h2>
            <button
              type="button"
              onClick={startEditing}
              className="ios-tap text-xs font-semibold text-accent hover:underline cursor-pointer"
            >
              تعديل
            </button>
          </div>
          <dl className="grid sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-[11px] font-medium text-ink-muted mb-1">الاسم الكامل</dt>
              <dd className="font-medium text-ink">{displayName}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-ink-muted mb-1">اسم المستخدم</dt>
              <dd className="font-mono text-ink" dir="ltr">
                {displayUsername ? `@${displayUsername}` : 'غير محدد'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[11px] font-medium text-ink-muted mb-1">النبذة التعريفية</dt>
              <dd className="text-ink-secondary leading-relaxed">
                {displayBio || 'لا توجد نبذة تعريفية مضافة بعد.'}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* Quick iOS Grouped Links */}
      <section className="ios-card overflow-hidden divide-y divide-[var(--border-hairline)]">
        {showButton('library') && (
          <Link to="/library" className="ios-tap px-5 py-4 flex items-center justify-between text-sm font-medium text-ink hover:bg-surface-subtle/50">
            <span className="inline-flex items-center gap-3"><Bookmark className="w-4 h-4 text-accent" /> مكتبتي وقوائم القراءة</span>
          </Link>
        )}
        <Link to="/notifications" className="ios-tap px-5 py-4 flex items-center justify-between text-sm font-medium text-ink hover:bg-surface-subtle/50">
          <span className="inline-flex items-center gap-3"><Bell className="w-4 h-4 text-accent" /> الإشعارات</span>
          {unreadNotifications > 0 && (
            <span className="font-mono tabular-nums text-xs text-accent font-semibold">{unreadNotifications}</span>
          )}
        </Link>
        {canAccessAdmin(role) && (
          <Link to="/admin" className="ios-tap px-5 py-4 flex items-center justify-between text-sm font-semibold text-accent hover:bg-surface-subtle/50">
            <span className="inline-flex items-center gap-3">
              <LayoutDashboard className="w-4 h-4" />
              {role === 'editor'
                ? 'لوحة المحرر'
                : role === 'contributor'
                ? 'لوحة الكاتب'
                : 'لوحة التحرير والإدارة'}
            </span>
          </Link>
        )}
      </section>

      {/* User's own submitted/published poems & texts */}
      <section className="ios-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 hairline-b">
          <div>
            <h2 className="text-base font-bold text-ink">قصائدي وكتاباتي</h2>
            <p className="text-xs text-ink-muted">
              مشاركاتك وأعمالك المنشورة عبر حسابك تظهر في ملفك العام وفي البحث.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user?.id && (
              <Link
                to={`/member/${encodeURIComponent(profile?.username || user.id)}`}
                className="ios-tap px-3.5 py-1.5 rounded-full bg-surface-subtle hairline text-xs font-medium text-ink hover:text-accent"
              >
                ملفي العام
              </Link>
            )}
            <Link
              to="/publish"
              className="ios-tap px-4 py-1.5 rounded-full bg-accent-soft text-accent text-xs font-semibold hover:opacity-90"
            >
              نشر كتابة أو قصيدة
            </Link>
          </div>
        </div>
        {myPosts.length === 0 ? (
          <p className="text-xs text-ink-muted">
            لم تنشر أي قصيدة أو نص بعد من خلال حسابك.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)]">
            {myPosts.map((post) => {
              const statusLabel =
                post.status === 'published'
                  ? 'منشور'
                  : post.status === 'in_review'
                  ? 'قيد المراجعة'
                  : post.status === 'archived'
                  ? 'مؤرشف'
                  : 'مسودة';
              return (
                <li key={post.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    {post.status === 'published' ? (
                      <Link
                        to={`/article/${post.slug}`}
                        className="font-semibold text-ink hover:text-accent truncate block"
                      >
                        {post.title}
                      </Link>
                    ) : (
                      <p className="font-semibold text-ink truncate">{post.title}</p>
                    )}
                    <p className="text-[11px] text-ink-muted">
                      {post.kind === 'poem' ? post.poetry_type || 'قصيدة' : 'نص / مقال'}
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-ink-secondary shrink-0">
                    {statusLabel}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Theme Preferences Card */}
      <section className="ios-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-ink">المظهر</h2>
          <p className="text-xs text-ink-muted">وللخلفيات والخطوط والألوان افتح زر «المظهر والخطوط» في الشريط العلوي.</p>
        </div>
        <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-surface-subtle">
          {([
            { id: 'light', label: 'فاتح', icon: Sun },
            { id: 'dark', label: 'داكن', icon: Moon },
            { id: 'system', label: 'تلقائي', icon: Monitor },
            { id: 'blue-glass', label: 'أزرق زجاجي', icon: Droplets },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setPreference(id)}
              className={`ios-tap px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                preference === id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Sign out */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSignOut}
          className="ios-tap px-5 min-h-[44px] rounded-full bg-surface-subtle hairline text-xs font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-1.5 cursor-pointer hover:bg-red-500/10"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );
}
