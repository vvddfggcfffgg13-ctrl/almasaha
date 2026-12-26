import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  FolderKanban,
  LayoutDashboard,
  Mail,
  MessageSquare,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { isSupabaseConfigured, STORAGE_BUCKETS } from '../lib/supabase';
import {
  bootstrapFirstFounder,
  checkHasFounder,
  deleteArticle,
  deleteCategory,
  deleteMediaAsset,
  fetchAdminArticles,
  fetchAdminComments,
  fetchAdminReports,
  fetchAdminSubmissions,
  fetchAdminUsers,
  fetchAuditLogs,
  fetchDashboardStats,
  fetchMediaLibrary,
  fetchNewsletterSubscribers,
  moderateComment,
  resolveReport,
  reviewSubmission,
  saveCategory,
  updateSiteSettings,
  updateUserRestriction,
  updateUserRole,
  uploadMediaFile,
  type DashboardStats,
} from '../services/adminService';
import { fetchAuthors, fetchCategories, fetchSiteSettings } from '../services/contentService';
import {
  canAccessAdmin,
  formatArabicDate,
  formatNumber,
  isAdminOrFounder,
  kindLabel,
  roleLabel,
  statusLabel,
  updateDocumentSeo,
} from '../lib/utils';
import { ArticleEditor } from '../components/admin/ArticleEditor';
import type {
  AppRole,
  Article,
  AuditLog,
  Author,
  Category,
  CommentItem,
  MediaAsset,
  NewsletterSubscriber,
  Profile,
  ReportItem,
  SiteSettingsMap,
  Submission,
} from '../types/database';

type AdminTab =
  | 'overview'
  | 'content'
  | 'categories'
  | 'submissions'
  | 'users'
  | 'comments'
  | 'media'
  | 'newsletter'
  | 'settings';

export function AdminDashboard() {
  const { user, role, loading: authLoading, refreshProfile } = useAuth();
  const { toast } = useToast();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [hasFounder, setHasFounder] = useState<boolean>(true);
  const [claimingFounder, setClaimingFounder] = useState(false);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [editingArticle, setEditingArticle] = useState<Article | null | 'new'>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [users, setUsers] = useState<Profile[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<SiteSettingsMap | null>(null);

  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [uploadBucket, setUploadBucket] = useState<string>(STORAGE_BUCKETS.articleImages);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    updateDocumentSeo('لوحة التحرير والإدارة | المساحة');
    if (isSupabaseConfigured) {
      checkHasFounder().then(setHasFounder);
    }
  }, []);

  const loadData = async () => {
    if (!isSupabaseConfigured || !user || !canAccessAdmin(role)) return;
    try {
      const [cats, auths, arts] = await Promise.all([
        fetchCategories(true),
        fetchAuthors(),
        fetchAdminArticles(),
      ]);
      setCategories(cats);
      setAuthors(auths);
      setArticles(arts);

      if (isAdminOrFounder(role)) {
        const [st, subs, usrs, cmts, reps, med, news, aud, set] = await Promise.all([
          fetchDashboardStats(),
          fetchAdminSubmissions(),
          fetchAdminUsers(),
          fetchAdminComments(),
          fetchAdminReports(),
          fetchMediaLibrary(),
          fetchNewsletterSubscribers(),
          fetchAuditLogs(),
          fetchSiteSettings(),
        ]);
        setStats(st);
        setSubmissions(subs);
        setUsers(usrs);
        setComments(cmts);
        setReports(reps);
        setMedia(med);
        setSubscribers(news);
        setLogs(aud);
        setSettings(set);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحميل بيانات لوحة الإدارة.', 'error');
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, role]);

  const handleClaimFounder = async () => {
    setClaimingFounder(true);
    try {
      await bootstrapFirstFounder();
      setHasFounder(true);
      await refreshProfile();
      toast('تم تعيين حسابك بوصفه المؤسس والمدير الأعلى بنجاح وأُغلقت آلية التفعيل.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تفعيل حساب المؤسس.', 'error');
    } finally {
      setClaimingFounder(false);
    }
  };

  // State 1: Supabase not yet configured
  if (!isSupabaseConfigured) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-8 animate-soft-enter">
        <div className="p-8 sm:p-10 rounded-xl bg-surface hairline space-y-6">
          <div className="space-y-2">
            <p className="text-xs text-accent font-medium">إعداد النظام الخلفي</p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">
              لوحة التحرير والإدارة بانتظار ربط Supabase
            </h1>
            <p className="text-sm text-ink-secondary leading-relaxed">
              تعتمد مجلة المساحة حصرياً على Supabase لإدارة المستخدمين والصلاحيات والمقالات والوسائط وسياسات الأمان (RLS). لا يُسمح بالدخول الإداري الوهمي أو تخزين الصلاحيات في المتصفح.
            </p>
          </div>
          <ol className="list-decimal list-inside space-y-2.5 text-sm text-ink-secondary leading-relaxed">
            <li>أنشئ مشروع Supabase جديد ونفّذ ملفات SQL في <code>supabase/migrations/</code> بالترتيب (001 إلى 004).</li>
            <li>أضف <code>VITE_SUPABASE_URL</code> و <code>VITE_SUPABASE_ANON_KEY</code> في متغيرات البيئة.</li>
            <li>سجّل حساب المؤسس الأول (مصطفى ناظم) من صفحة تسجيل الدخول، ثم فعّله بأمان من هنا أو عبر SQL Editor.</li>
          </ol>
          <p className="text-xs text-ink-muted">
            راجع ملف <code>SETUP.md</code> في جذر المشروع للتعليمات الكاملة خطوة بخطوة.
          </p>
          <Link to="/" className="inline-flex px-5 py-2.5 rounded-lg bg-surface-subtle text-sm font-medium text-ink">
            العودة إلى واجهة المجلة
          </Link>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return <div className="max-w-3xl mx-auto px-4 py-20 text-center text-sm text-ink-muted">جارٍ التحقق من الجلسة والصلاحيات...</div>;
  }

  // State 2: Not signed in
  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5">
        <ShieldCheck className="w-10 h-10 text-accent mx-auto" strokeWidth={1.5} />
        <h1 className="font-display text-3xl text-ink">بوابة التحرير والإدارة</h1>
        <p className="text-sm text-ink-secondary">يرجى تسجيل الدخول بحساب مخوّل للوصول إلى لوحة التحكم.</p>
        <Link to="/auth" className="inline-flex px-6 py-2.5 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-sm font-medium">
          تسجيل الدخول
        </Link>
      </div>
    );
  }

  // State 3: Safe one-time first founder setup (only when ZERO founder rows exist)
  if (!hasFounder && role !== 'founder') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 animate-soft-enter">
        <div className="p-8 rounded-xl bg-surface hairline space-y-5 text-center">
          <ShieldCheck className="w-10 h-10 text-accent mx-auto" strokeWidth={1.5} />
          <h1 className="font-display text-3xl font-bold text-ink">تفعيل حساب المؤسس الأول</h1>
          <p className="text-sm text-ink-secondary leading-relaxed">
            لا يوجد حالياً أي حساب بصلاحية «المؤسس / المدير الأعلى» في قاعدة البيانات. يمكنك تفعيل هذا الحساب ({user.email}) الآن، وستُقفل هذه الآلية نهائياً بعد التفعيل وتُسجّل في <code>audit_logs</code>.
          </p>
          <button
            type="button"
            disabled={claimingFounder}
            onClick={handleClaimFounder}
            className="w-full min-h-[44px] rounded-lg bg-accent hover:bg-accent-hover text-white dark:text-[#0E0F12] text-sm font-medium cursor-pointer"
          >
            {claimingFounder ? 'جارٍ التفعيل...' : 'تعيين هذا الحساب كمؤسس ومدير أعلى'}
          </button>
        </div>
      </div>
    );
  }

  // State 4: Unauthorized role
  if (!canAccessAdmin(role)) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl text-ink">غير مصرّح لك بالدخول</h1>
        <p className="text-sm text-ink-secondary">
          دورك الحالي هو «{roleLabel(role)}». تقتصر لوحة التحرير على الكتّاب المساهمين والمحررين ورئيس التحرير والمؤسس.
        </p>
        <Link to="/join" className="inline-flex px-5 py-2.5 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-sm font-medium">
          تقديم طلب انضمام ككاتب
        </Link>
      </div>
    );
  }

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim() || !newCatSlug.trim()) return;
    setBusy(true);
    try {
      await saveCategory(
        { name_ar: newCatName, slug: newCatSlug, description: newCatDesc, display_order: categories.length + 1 },
        user.id
      );
      setNewCatName('');
      setNewCatSlug('');
      setNewCatDesc('');
      toast('تمت إضافة القسم.', 'success');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر إضافة القسم.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      await uploadMediaFile(uploadBucket, file, user.id, uploadBucket);
      toast('تم رفع الملف إلى Supabase Storage.', 'success');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر رفع الملف.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean }> = [
    { id: 'overview', label: 'الرئيسية', icon: LayoutDashboard },
    { id: 'content', label: 'المقالات والمحتوى', icon: FileText },
    { id: 'categories', label: 'الأقسام', icon: FolderKanban, adminOnly: true },
    { id: 'submissions', label: 'طلبات الكتّاب', icon: UserCheck, adminOnly: true },
    { id: 'users', label: 'المستخدمون والأدوار', icon: Users, adminOnly: true },
    { id: 'comments', label: 'التعليقات والبلاغات', icon: MessageSquare, adminOnly: true },
    { id: 'media', label: 'الوسائط', icon: Upload, adminOnly: true },
    { id: 'newsletter', label: 'النشرة البريدية', icon: Mail, adminOnly: true },
    { id: 'settings', label: 'إعدادات الموقع', icon: Settings, adminOnly: true },
  ];

  const visibleTabs = tabs.filter((t) => !t.adminOnly || isAdminOrFounder(role));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid lg:grid-cols-12 gap-8 animate-soft-enter">
      {/* Sidebar */}
      <aside className="lg:col-span-3 space-y-6">
        <div className="p-5 rounded-xl bg-surface hairline space-y-1">
          <p className="text-xs text-accent font-medium">{roleLabel(role)}</p>
          <p className="font-display text-2xl font-bold text-ink">إدارة المساحة</p>
        </div>

        <nav className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
          {visibleTabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setEditingArticle(null);
              }}
              className={`px-3.5 py-2.5 rounded-lg text-sm font-medium inline-flex items-center gap-2.5 whitespace-nowrap cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-accent text-white dark:text-[#0E0F12]'
                  : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </aside>

      {/* Main Panel */}
      <div className="lg:col-span-9 space-y-8 min-w-0">
        {editingArticle ? (
          <ArticleEditor
            initial={editingArticle === 'new' ? null : editingArticle}
            categories={categories}
            authors={authors}
            onClose={() => setEditingArticle(null)}
            onSaved={() => {
              setEditingArticle(null);
              loadData();
            }}
          />
        ) : tab === 'overview' ? (
          <div className="space-y-8">
            <div className="flex items-center justify-between gap-4">
              <h1 className="font-display text-3xl font-bold text-ink">نظرة عامة</h1>
              <button
                type="button"
                onClick={() => {
                  setTab('content');
                  setEditingArticle('new');
                }}
                className="px-4 py-2 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> مادة جديدة
              </button>
            </div>

            {stats && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'إجمالي المواد', value: stats.articlesCount },
                  { label: 'المنشورة', value: stats.publishedCount },
                  { label: 'قيد المراجعة', value: stats.inReviewCount },
                  { label: 'المستخدمون', value: stats.usersCount },
                  { label: 'التعليقات', value: stats.commentsCount },
                  { label: 'طلبات الكتّاب', value: stats.submissionsPendingCount },
                  { label: 'بلاغات مفتوحة', value: stats.openReportsCount },
                  { label: 'إجمالي القراءات', value: stats.totalViews },
                ].map((k) => (
                  <div key={k.label} className="p-5 rounded-xl bg-surface hairline space-y-1">
                    <p className="text-xs text-ink-muted">{k.label}</p>
                    <p className="font-mono text-2xl font-medium tabular-nums text-ink">
                      {formatNumber(k.value)}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {logs.length > 0 && (
              <section className="p-6 rounded-xl bg-surface hairline space-y-4">
                <h2 className="font-semibold text-base text-ink">أحدث النشاطات الإدارية</h2>
                <div className="divide-y divide-[var(--border-hairline)] text-xs">
                  {logs.slice(0, 8).map((l) => (
                    <div key={l.id} className="py-2.5 flex items-center justify-between gap-4">
                      <span className="text-ink-secondary">{l.action} · {l.entity_type}</span>
                      <span className="text-ink-muted">{formatArabicDate(l.created_at)}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : tab === 'content' ? (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-4">
              <h1 className="font-display text-3xl font-bold text-ink">إدارة المحتوى</h1>
              <button
                type="button"
                onClick={() => setEditingArticle('new')}
                className="px-4 py-2 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> إنشاء مقال أو قصيدة
              </button>
            </div>

            <div className="rounded-xl bg-surface hairline divide-y divide-[var(--border-hairline)]">
              {articles.length === 0 ? (
                <p className="p-8 text-sm text-ink-muted text-center">لا توجد مواد بعد.</p>
              ) : (
                articles.map((art) => (
                  <div key={art.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs text-ink-muted">
                        <span className="text-accent">{statusLabel(art.status)}</span> · {kindLabel(art.kind)} · {art.category?.name_ar || 'بدون قسم'}
                      </p>
                      <p className="font-semibold text-sm text-ink truncate">{art.title}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingArticle(art)}
                        className="px-3 py-1.5 rounded-lg bg-surface-subtle text-xs text-ink cursor-pointer"
                      >
                        تعديل
                      </button>
                      {isAdminOrFounder(role) && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteArticle(art.id, user.id);
                            toast('تم حذف المادة.', 'success');
                            loadData();
                          }}
                          className="p-1.5 text-ink-muted hover:text-red-600 cursor-pointer"
                          aria-label="حذف"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : tab === 'categories' ? (
          <div className="space-y-6">
            <h1 className="font-display text-3xl font-bold text-ink">إدارة الأقسام</h1>
            <form onSubmit={handleAddCategory} className="p-5 rounded-xl bg-surface hairline grid sm:grid-cols-4 gap-3">
              <input value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="اسم القسم بالعربية" className="px-3 py-2 rounded-lg bg-canvas hairline text-xs text-ink" required />
              <input value={newCatSlug} onChange={(e) => setNewCatSlug(e.target.value)} placeholder="slug (مثال: essays)" dir="ltr" className="px-3 py-2 rounded-lg bg-canvas hairline text-xs text-ink text-right" required />
              <input value={newCatDesc} onChange={(e) => setNewCatDesc(e.target.value)} placeholder="وصف مختصر" className="px-3 py-2 rounded-lg bg-canvas hairline text-xs text-ink" />
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-xs font-medium cursor-pointer">
                إضافة قسم
              </button>
            </form>
            <div className="rounded-xl bg-surface hairline divide-y divide-[var(--border-hairline)]">
              {categories.map((c) => (
                <div key={c.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-ink">{c.name_ar}</p>
                    <p className="text-xs text-ink-muted" dir="ltr">{c.slug}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteCategory(c.id, user.id);
                      toast('تم حذف القسم.', 'success');
                      loadData();
                    }}
                    className="p-2 text-ink-muted hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'submissions' ? (
          <div className="space-y-6">
            <h1 className="font-display text-3xl font-bold text-ink">طلبات الانضمام للكتّاب</h1>
            {submissions.length === 0 ? (
              <p className="text-sm text-ink-muted">لا توجد طلبات انضمام حالياً.</p>
            ) : (
              <div className="space-y-4">
                {submissions.map((s) => (
                  <div key={s.id} className="p-6 rounded-xl bg-surface hairline space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-base text-ink">{s.full_name}</h3>
                        <p className="text-xs text-accent">{s.specialty} · <span dir="ltr">{s.email}</span></p>
                      </div>
                      <span className="text-xs text-ink-muted">{s.status}</span>
                    </div>
                    <p className="text-sm text-ink-secondary leading-relaxed">{s.bio}</p>
                    <p className="text-xs text-ink-muted whitespace-pre-line bg-canvas p-3 rounded-lg">{s.writing_samples}</p>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await reviewSubmission(s.id, 'approved', 'تم القبول من الإدارة', user.id);
                          toast('تم قبول الطلب.', 'success');
                          loadData();
                        }}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium cursor-pointer"
                      >
                        قبول
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await reviewSubmission(s.id, 'rejected', 'تم الاعتذار عن الطلب', user.id);
                          toast('تم رفض الطلب.', 'info');
                          loadData();
                        }}
                        className="px-4 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium cursor-pointer"
                      >
                        رفض
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : tab === 'users' ? (
          <div className="space-y-6">
            <h1 className="font-display text-3xl font-bold text-ink">إدارة المستخدمين والأدوار</h1>
            <div className="rounded-xl bg-surface hairline divide-y divide-[var(--border-hairline)]">
              {users.map((u) => (
                <div key={u.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-ink">{u.full_name || 'عضو'}</p>
                    <p className="text-xs text-ink-muted">{roleLabel(u.role)} {u.is_banned ? '· محظور' : u.is_restricted ? '· مقيّد' : ''}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {role === 'founder' && u.id !== user.id && (
                      <select
                        value={u.role ?? 'reader'}
                        onChange={async (e) => {
                          await updateUserRole(u.id, e.target.value as AppRole, user.id);
                          toast('تم تحديث الدور.', 'success');
                          loadData();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-canvas hairline text-xs text-ink"
                      >
                        <option value="reader">قارئ / عضو</option>
                        <option value="contributor">كاتب مساهم</option>
                        <option value="editor">محرر</option>
                        <option value="editor_in_chief">رئيس التحرير</option>
                        <option value="founder">المؤسس</option>
                      </select>
                    )}
                    {u.id !== user.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateUserRestriction(u.id, { is_restricted: !u.is_restricted }, user.id);
                          toast('تم تحديث حالة التقييد.', 'success');
                          loadData();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-surface-subtle text-xs text-ink cursor-pointer"
                      >
                        {u.is_restricted ? 'فك التقييد' : 'تقييد'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'comments' ? (
          <div className="space-y-8">
            <section className="space-y-4">
              <h1 className="font-display text-3xl font-bold text-ink">التعليقات والبلاغات</h1>
              <div className="rounded-xl bg-surface hairline divide-y divide-[var(--border-hairline)]">
                {comments.map((c) => (
                  <div key={c.id} className="p-4 flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 flex-1">
                      <p className="text-xs text-ink-muted">{c.profile?.full_name} · {formatArabicDate(c.created_at)}</p>
                      <p className="text-sm text-ink-secondary">{c.body}</p>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <button type="button" onClick={async () => { await moderateComment(c.id, { is_pinned: !c.is_pinned }, user.id); loadData(); }} className="px-2.5 py-1 rounded bg-surface-subtle cursor-pointer">
                        {c.is_pinned ? 'إلغاء التثبيت' : 'تثبيت'}
                      </button>
                      <button type="button" onClick={async () => { await moderateComment(c.id, { is_hidden: !c.is_hidden }, user.id); loadData(); }} className="px-2.5 py-1 rounded bg-surface-subtle cursor-pointer">
                        {c.is_hidden ? 'إظهار' : 'إخفاء'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">البلاغات ({reports.length})</h2>
              <div className="rounded-xl bg-surface hairline divide-y divide-[var(--border-hairline)]">
                {reports.map((r) => (
                  <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs text-accent">{r.target_type} · {r.status}</p>
                      <p className="text-sm text-ink-secondary">{r.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await resolveReport(r.id, 'resolved', 'تمت المراجعة', user.id);
                        toast('تم إغلاق البلاغ.', 'success');
                        loadData();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-surface-subtle text-xs text-ink cursor-pointer"
                    >
                      تمت المعالجة
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : tab === 'media' ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h1 className="font-display text-3xl font-bold text-ink">مكتبة الوسائط</h1>
              <div className="flex items-center gap-2">
                <select value={uploadBucket} onChange={(e) => setUploadBucket(e.target.value)} className="px-3 py-2 rounded-lg bg-surface hairline text-xs text-ink">
                  <option value={STORAGE_BUCKETS.articleImages}>صور المقالات</option>
                  <option value={STORAGE_BUCKETS.articleCovers}>أغلفة المقالات</option>
                  <option value={STORAGE_BUCKETS.podcastAudio}>ملفات صوتية</option>
                  <option value={STORAGE_BUCKETS.podcastCovers}>أغلفة بودكاست</option>
                  <option value={STORAGE_BUCKETS.videos}>ملفات فيديو</option>
                </select>
                <label className="px-4 py-2 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-xs font-medium cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>رفع ملف</span>
                  <input type="file" onChange={handleUploadMedia} className="sr-only" />
                </label>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
              {media.map((m) => (
                <div key={m.id} className="p-3 rounded-xl bg-surface hairline space-y-2">
                  {m.mime_type.startsWith('image/') && m.public_url && (
                    <img src={m.public_url} alt={m.file_name} className="w-full aspect-[4/3] object-cover rounded-lg" />
                  )}
                  <p className="text-xs text-ink truncate">{m.file_name}</p>
                  <div className="flex items-center justify-between text-[11px] text-ink-muted">
                    <span>{m.bucket}</span>
                    <button type="button" onClick={async () => { await deleteMediaAsset(m, user.id); loadData(); }} className="text-red-600 cursor-pointer">
                      حذف
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'newsletter' ? (
          <div className="space-y-6">
            <h1 className="font-display text-3xl font-bold text-ink">مشتركو النشرة البريدية ({subscribers.length})</h1>
            <div className="rounded-xl bg-surface hairline divide-y divide-[var(--border-hairline)]">
              {subscribers.map((sub) => (
                <div key={sub.id} className="p-4 flex items-center justify-between text-xs">
                  <span dir="ltr" className="text-ink">{sub.email}</span>
                  <span className="text-ink-muted">{sub.status === 'active' ? 'فعّال' : 'ملغى'} · {formatArabicDate(sub.subscribed_at)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          settings && (
            <div className="space-y-6">
              <h1 className="font-display text-3xl font-bold text-ink">إعدادات الموقع و SEO</h1>
              <div className="p-6 rounded-xl bg-surface hairline space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-muted">اسم المجلة</label>
                  <input
                    value={settings.general.site_name}
                    onChange={(e) => setSettings({ ...settings, general: { ...settings.general, site_name: e.target.value } })}
                    className="w-full min-h-[42px] px-3 rounded-lg bg-canvas hairline text-sm text-ink"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-muted">وصف المجلة</label>
                  <input
                    value={settings.general.tagline}
                    onChange={(e) => setSettings({ ...settings, general: { ...settings.general, tagline: e.target.value } })}
                    className="w-full min-h-[42px] px-3 rounded-lg bg-canvas hairline text-sm text-ink"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-muted">عنوان SEO الافتراضي</label>
                  <input
                    value={settings.seo.default_title}
                    onChange={(e) => setSettings({ ...settings, seo: { ...settings.seo, default_title: e.target.value } })}
                    className="w-full min-h-[42px] px-3 rounded-lg bg-canvas hairline text-sm text-ink"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await Promise.all([
                      updateSiteSettings('general', settings.general, user.id),
                      updateSiteSettings('seo', settings.seo, user.id),
                    ]);
                    toast('تم حفظ إعدادات الموقع.', 'success');
                  }}
                  className="px-6 py-2.5 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-sm font-medium cursor-pointer"
                >
                  حفظ الإعدادات
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
