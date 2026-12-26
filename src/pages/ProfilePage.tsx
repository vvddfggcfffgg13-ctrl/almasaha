import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Bookmark, LayoutDashboard, LogOut, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { requireSupabase, STORAGE_BUCKETS } from '../lib/supabase';
import { uploadMediaFile } from '../services/adminService';
import { canAccessAdmin, roleLabel, updateDocumentSeo } from '../lib/utils';

export function ProfilePage() {
  const { user, profile, role, loading, signOut, refreshProfile, unreadNotifications } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    updateDocumentSeo('الملف الشخصي | المساحة');
  }, []);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setUsername(profile.username || '');
      setBio(profile.bio || '');
    }
  }, [profile]);

  if (loading) {
    return <div className="max-w-3xl mx-auto px-4 py-20 text-center text-sm text-ink-muted">جارٍ تحميل الحساب...</div>;
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5">
        <h1 className="font-display text-3xl text-ink">سجّل دخولك للوصول إلى ملفك الشخصي</h1>
        <Link
          to="/auth"
          className="inline-flex px-6 py-2.5 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-sm font-medium"
        >
          تسجيل الدخول
        </Link>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const client = requireSupabase();
      const { error } = await client
        .from('profiles')
        .update({
          full_name: fullName.trim(),
          username: username.trim() || null,
          bio: bio.trim(),
        })
        .eq('id', user.id);
      if (error) throw error;
      await refreshProfile();
      toast('تم تحديث ملفك الشخصي بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ التعديلات.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const asset = await uploadMediaFile(STORAGE_BUCKETS.authorAvatars, file, user.id, 'avatars', fullName);
      const client = requireSupabase();
      const { error } = await client
        .from('profiles')
        .update({ avatar_url: asset.public_url })
        .eq('id', user.id);
      if (error) throw error;
      await refreshProfile();
      toast('تم تحديث الصورة الشخصية.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر رفع الصورة.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    toast('تم تسجيل الخروج.', 'info');
    navigate('/');
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 animate-soft-enter">
      <header className="flex flex-wrap items-start justify-between gap-6 pb-8 hairline-b">
        <div className="flex items-center gap-5">
          <div className="relative w-20 h-20 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-3xl text-ink overflow-hidden shrink-0">
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt={fullName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              (fullName || user.email || 'ع').slice(0, 1)
            )}
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-3xl font-bold text-ink">{fullName || 'عضو المساحة'}</h1>
            <p className="text-xs text-accent font-medium">{roleLabel(role)}</p>
            <p className="text-xs text-ink-muted" dir="ltr">{user.email}</p>
          </div>
        </div>

        <label className="px-4 py-2 rounded-lg bg-surface-subtle hover:bg-line text-xs font-medium text-ink inline-flex items-center gap-2 cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          <span>{uploadingAvatar ? 'جارٍ الرفع...' : 'تغيير الصورة'}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleAvatarUpload} className="sr-only" />
        </label>
      </header>

      <div className="flex flex-wrap gap-3">
        <Link to="/library" className="px-4 py-2 rounded-lg bg-surface hairline text-xs font-medium text-ink inline-flex items-center gap-2 hover:border-[var(--border-strong)]">
          <Bookmark className="w-4 h-4 text-accent" /> مكتبتي
        </Link>
        <Link to="/notifications" className="px-4 py-2 rounded-lg bg-surface hairline text-xs font-medium text-ink inline-flex items-center gap-2 hover:border-[var(--border-strong)]">
          <Bell className="w-4 h-4 text-accent" /> الإشعارات
          {unreadNotifications > 0 && <span className="font-mono tabular-nums text-accent">({unreadNotifications})</span>}
        </Link>
        {canAccessAdmin(role) && (
          <Link to="/admin" className="px-4 py-2 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-xs font-medium inline-flex items-center gap-2">
            <LayoutDashboard className="w-4 h-4" /> لوحة التحرير والإدارة
          </Link>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          className="px-4 py-2 rounded-lg bg-surface-subtle text-xs font-medium text-ink-secondary hover:text-red-600 inline-flex items-center gap-2 cursor-pointer mr-auto"
        >
          <LogOut className="w-4 h-4" /> تسجيل الخروج
        </button>
      </div>

      <form onSubmit={handleSave} className="p-8 rounded-xl bg-surface hairline space-y-5">
        <h2 className="font-display text-2xl font-bold text-ink">تحديث بيانات الحساب</h2>
        <div className="grid sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label htmlFor="pf-name" className="text-xs font-medium text-ink-secondary">الاسم الكامل</label>
            <input
              id="pf-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-lg bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pf-user" className="text-xs font-medium text-ink-secondary">اسم المستخدم (إنجليزي بدون مسافات)</label>
            <input
              id="pf-user"
              type="text"
              dir="ltr"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="mustafa_nadhim"
              className="w-full min-h-[44px] px-3.5 rounded-lg bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="pf-bio" className="text-xs font-medium text-ink-secondary">نبذة مختصرة</label>
          <textarea
            id="pf-bio"
            rows={4}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full p-3.5 rounded-lg bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white dark:text-[#0E0F12] text-sm font-medium cursor-pointer disabled:opacity-60"
        >
          {saving ? 'جارٍ الحفظ...' : 'حفظ التغييرات'}
        </button>
      </form>
    </div>
  );
}
