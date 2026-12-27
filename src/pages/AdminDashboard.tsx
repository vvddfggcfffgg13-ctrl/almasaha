import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  Check,
  Copy,
  Edit3,
  Eye,
  FileText,
  FolderKanban,
  History,
  LayoutDashboard,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured, STORAGE_BUCKETS } from '../lib/supabase';
import {
  bootstrapFirstFounder,
  checkHasFounder,
  countArticlesInCategory,
  deleteAdminComment,
  deleteArticle,
  deleteAuthor,
  deleteCategory,
  deleteMediaAsset,
  ensureCoreCategories,
  fetchAdminArticles,
  fetchAdminComments,
  fetchAdminReports,
  fetchAdminSubmissions,
  fetchAdminUsers,
  fetchArchiveEmailSetting,
  fetchAuditLogs,
  fetchDashboardStats,
  fetchMediaLibrary,
  fetchNewsletterSubscribers,
  fetchSubmissionEmailLogs,
  moderateComment,
  resolveReport,
  saveAuthor,
  saveCategory,
  updateArchiveEmailSetting,
  updateArticleStatus,
  updateSiteSettings,
  uploadMediaFile,
  type DashboardStats,
} from '../services/adminService';
import { fetchAuthors, fetchCategories, fetchSiteSettings } from '../services/contentService';
import {
  canAccessAdmin,
  formatArabicDate,
  formatNumber,
  isAdminOrFounder,
  isEditorOrHigher,
  kindLabel,
  roleLabel,
  statusLabel,
} from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import { EDITORIAL_CATEGORIES } from '../lib/editorialCategories';
import { ArticleEditor } from '../components/admin/ArticleEditor';
import { SubmissionsManager } from '../components/admin/SubmissionsManager';
import { EmailLogsTab } from '../components/admin/EmailLogsTab';
import { UsersManager } from '../components/admin/UsersManager';
import { AuditLogsTab } from '../components/admin/AuditLogsTab';
import { EmptyState } from '../components/ui/EmptyState';
import type {
  AppRole,
  Article,
  ArticleStatus,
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
  SubmissionEmailLog,
} from '../types/database';

type AdminTab =
  | 'overview'
  | 'articles'
  | 'categories'
  | 'authors'
  | 'editorial-board'
  | 'users'
  | 'submissions'
  | 'emails'
  | 'comments'
  | 'media'
  | 'audit-logs'
  | 'settings';

const VALID_ADMIN_TABS: readonly AdminTab[] = [
  'overview',
  'articles',
  'categories',
  'authors',
  'editorial-board',
  'users',
  'submissions',
  'emails',
  'comments',
  'media',
  'audit-logs',
  'settings',
];

interface ConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

const getEditorialOrder = (author: Author): number => {
  const n = Number(author.social_links?.editorial_order);
  return Number.isFinite(n) ? n : 9999;
};

export function AdminDashboard() {
  const { user, role, loading: authLoading, roleLoading, roleError, refreshProfile } = useAuth();
  const { refreshSettings } = useSiteSettings();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const requestedSubmissionId = searchParams.get('submission');
  const initialTab: AdminTab =
    requestedTab && (VALID_ADMIN_TABS as readonly string[]).includes(requestedTab)
      ? (requestedTab as AdminTab)
      : 'overview';

  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(
    requestedSubmissionId
  );
  const [selectedUserIdForTab, setSelectedUserIdForTab] = useState<string | null>(null);

  useEffect(() => {
    if (requestedTab && (VALID_ADMIN_TABS as readonly string[]).includes(requestedTab)) {
      setTab(requestedTab as AdminTab);
    }
    if (requestedSubmissionId) {
      setSelectedSubmissionId(requestedSubmissionId);
    }
  }, [requestedTab, requestedSubmissionId]);
  const [hasFounder, setHasFounder] = useState<boolean>(true);
  const [claimingFounder, setClaimingFounder] = useState(false);

  const [loading, setLoading] = useState(false);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<string, string>>>({});
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [articleFilter, setArticleFilter] = useState<'all' | ArticleStatus>('all');
  const [editingArticle, setEditingArticle] = useState<Article | null | 'new'>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catOrder, setCatOrder] = useState('0');
  const [catActive, setCatActive] = useState(true);

  const [authors, setAuthors] = useState<Author[]>([]);
  const [editingAuthor, setEditingAuthor] = useState<Partial<Author> | null>(null);
  const [authorMode, setAuthorMode] = useState<'author' | 'board'>('author');
  const [authorAvatarUploading, setAuthorAvatarUploading] = useState(false);
  const authorFileInputRef = useRef<HTMLInputElement>(null);

  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [emailLogs, setEmailLogs] = useState<SubmissionEmailLog[]>([]);
  const [emailMigrationMissing, setEmailMigrationMissing] = useState(false);
  const [sendEmailOnArchive, setSendEmailOnArchive] = useState(false);
  const [users, setUsers] = useState<Profile[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<SiteSettingsMap | null>(null);
  const [settingsTab, setSettingsTab] = useState<
    'general' | 'contact' | 'about' | 'policies' | 'social' | 'seo' | 'newsletter'
  >('general');

  const [uploadBucket, setUploadBucket] = useState<string>(STORAGE_BUCKETS.articleImages);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    applyPageSeo({
      title: 'لوحة التحرير والإدارة | المساحة',
      path: '/admin',
      noindex: true,
    });
    if (isSupabaseConfigured) {
      checkHasFounder().then(setHasFounder);
    }
  }, []);

  /**
   * تحميل كل قسم بشكل مستقل عبر Promise.allSettled
   * حتى لا يؤدي فشل جدول واحد إلى تعطيل بقية لوحة الإدارة أو إظهار خطأ شامل بعد نجاح الحفظ.
   */
  const loadData = async () => {
    if (!isSupabaseConfigured || !user || !canAccessAdmin(role)) return;
    setLoading(true);
    const errors: Partial<Record<string, string>> = {};
    const extractMsg = (reason: unknown, fallback: string) =>
      formatSupabaseError(reason, fallback);

    const coreResults = await Promise.allSettled([
      fetchCategories(true),
      fetchAuthors(),
      fetchAdminArticles(),
    ]);

    if (coreResults[0].status === 'fulfilled') setCategories(coreResults[0].value);
    else errors.categories = extractMsg(coreResults[0].reason, 'تعذّر تحميل الأقسام.');

    if (coreResults[1].status === 'fulfilled') setAuthors(coreResults[1].value);
    else errors.authors = extractMsg(coreResults[1].reason, 'تعذّر تحميل الكتّاب.');

    if (coreResults[2].status === 'fulfilled') setArticles(coreResults[2].value);
    else errors.articles = extractMsg(coreResults[2].reason, 'تعذّر تحميل المقالات.');

    if (isAdminOrFounder(role)) {
      const adminResults = await Promise.allSettled([
        fetchDashboardStats(),
        fetchAdminSubmissions(),
        fetchAdminUsers(),
        fetchAdminComments(),
        fetchAdminReports(),
        fetchMediaLibrary(),
        fetchNewsletterSubscribers(),
        fetchAuditLogs(),
        fetchSiteSettings(),
        fetchSubmissionEmailLogs(),
        fetchArchiveEmailSetting(),
      ]);

      if (adminResults[0].status === 'fulfilled') setStats(adminResults[0].value);
      else errors.overview = extractMsg(adminResults[0].reason, 'تعذّر تحميل الإحصائيات.');

      if (adminResults[1].status === 'fulfilled') setSubmissions(adminResults[1].value);
      else errors.submissions = extractMsg(adminResults[1].reason, 'تعذّر تحميل طلبات الانضمام.');

      if (adminResults[2].status === 'fulfilled') setUsers(adminResults[2].value);
      else errors.users = extractMsg(adminResults[2].reason, 'تعذّر تحميل المستخدمين.');

      if (adminResults[3].status === 'fulfilled') setComments(adminResults[3].value);
      else errors.comments = extractMsg(adminResults[3].reason, 'تعذّر تحميل التعليقات.');

      if (adminResults[4].status === 'fulfilled') setReports(adminResults[4].value);
      else errors.reports = extractMsg(adminResults[4].reason, 'تعذّر تحميل البلاغات.');

      if (adminResults[5].status === 'fulfilled') setMedia(adminResults[5].value);
      else errors.media = extractMsg(adminResults[5].reason, 'تعذّر تحميل مكتبة الوسائط.');

      if (adminResults[6].status === 'fulfilled') setSubscribers(adminResults[6].value);
      else errors.newsletter = extractMsg(adminResults[6].reason, 'تعذّر تحميل مشتركي النشرة.');

      if (adminResults[7].status === 'fulfilled') setLogs(adminResults[7].value);
      else errors['audit-logs'] = extractMsg(adminResults[7].reason, 'تعذّر تحميل سجل التدقيق.');

      if (adminResults[8].status === 'fulfilled') setSettings(adminResults[8].value);
      else errors.settings = extractMsg(adminResults[8].reason, 'تعذّر تحميل إعدادات المجلة.');

      if (adminResults[9].status === 'fulfilled') {
        setEmailLogs(adminResults[9].value.logs);
        setEmailMigrationMissing(adminResults[9].value.migrationMissing);
      }
      if (adminResults[10].status === 'fulfilled') {
        setSendEmailOnArchive(adminResults[10].value);
      }
    }

    setSectionErrors(errors);
    setLoading(false);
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

  const runConfirmed = async () => {
    if (!confirmState || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر إتمام العملية.', 'error');
    } finally {
      setConfirmBusy(false);
    }
  };

  /* ========== حالات الوصول والتحقق ========== */

  if (!isSupabaseConfigured) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14 space-y-6 animate-soft-enter">
        <div className="ios-card-lg p-7 sm:p-10 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-accent">إعداد النظام الخلفي</p>
            <h1 className="text-2xl sm:text-3xl font-bold text-ink">
              لوحة الإدارة بانتظار ربط Supabase
            </h1>
            <p className="text-sm text-ink-secondary leading-relaxed">
              تعتمد مجلة المساحة حصرياً على Supabase لإدارة المستخدمين والصلاحيات والمقالات والوسائط وسياسات الأمان (RLS). لا يُسمح بالدخول الإداري الوهمي أو عرض بيانات تجريبية بدلاً من البيانات الحقيقية.
            </p>
          </div>
          <ol className="list-decimal list-inside space-y-2 text-sm text-ink-secondary leading-relaxed">
            <li>نفّذ ملفات SQL في <code>supabase/migrations/</code> (001 إلى 006) عبر SQL Editor.</li>
            <li>أضف <code>VITE_SUPABASE_URL</code> و <code>VITE_SUPABASE_ANON_KEY</code> في متغيرات البيئة.</li>
            <li>سجّل حساب المؤسس الأول (مصطفى ناظم) وفعّله بأمان من هنا.</li>
          </ol>
          <div className="flex flex-wrap gap-3">
            <Link to="/" className="ios-tap inline-flex items-center min-h-[44px] px-6 rounded-full bg-accent text-white text-sm font-medium">
              العودة إلى الرئيسية
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (authLoading || (Boolean(user) && roleLoading)) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center text-sm text-ink-muted">
        جارٍ التحقق من الجلسة والصلاحيات من قاعدة البيانات...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <EmptyState
          icon={<ShieldCheck className="w-7 h-7" />}
          title="بوابة التحرير والإدارة"
          description="يرجى تسجيل الدخول بحساب مخوّل للوصول إلى لوحة التحكم وإدارة محتوى المساحة."
          actionLabel="تسجيل الدخول"
          actionTo="/auth"
        />
      </div>
    );
  }

  if (!hasFounder && role !== 'founder') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 animate-soft-enter">
        <div className="ios-card-lg p-8 space-y-5 text-center">
          <div className="w-14 h-14 rounded-2xl bg-accent-soft text-accent inline-flex items-center justify-center mx-auto">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">تفعيل حساب المؤسس الأول</h1>
          <p className="text-sm text-ink-secondary leading-relaxed">
            لا يوجد حالياً أي حساب بصلاحية «المؤسس / المدير الأعلى» في قاعدة البيانات. يمكنك تفعيل هذا الحساب ({user.email}) الآن، وستُقفل هذه الآلية نهائياً بعد التفعيل.
          </p>
          <button
            type="button"
            disabled={claimingFounder}
            onClick={handleClaimFounder}
            className="ios-tap w-full min-h-[46px] rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {claimingFounder ? 'جارٍ التفعيل...' : 'تعيين هذا الحساب كمؤسس ومدير أعلى'}
          </button>
        </div>
      </div>
    );
  }

  if (roleError) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="ios-card-lg p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-700 dark:text-amber-300 inline-flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-ink">تعذّر التحقق من صلاحيات الحساب</h1>
          <p className="text-sm text-ink-secondary leading-relaxed">{roleError}</p>
          <button
            type="button"
            onClick={() => refreshProfile()}
            className="ios-tap px-6 min-h-[42px] rounded-full bg-accent text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>إعادة التحقق من الدور</span>
          </button>
        </div>
      </div>
    );
  }

  if (!canAccessAdmin(role)) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <EmptyState
          icon={<ShieldCheck className="w-7 h-7" />}
          title="غير مصرّح لك بالدخول"
          description={`دورك الحالي المسجّل في قاعدة البيانات هو «${roleLabel(role)}». تقتصر لوحة التحرير على الكتّاب المساهمين والمحررين ورئيس التحرير والمؤسس.`}
          actionLabel="تقديم طلب انضمام"
          actionTo="/join"
        />
      </div>
    );
  }

  /* ========== دوال إدارة الأقسام ========== */

  const resetCategoryForm = () => {
    setEditingCategoryId(null);
    setCatName('');
    setCatNameEn('');
    setCatSlug('');
    setCatDesc('');
    setCatOrder(String(categories.length + 1));
    setCatActive(true);
  };

  const startEditCategory = (cat: Category) => {
    setEditingCategoryId(cat.id);
    setCatName(cat.name_ar);
    setCatNameEn(cat.name_en || '');
    setCatSlug(cat.slug);
    setCatDesc(cat.description || '');
    setCatOrder(String(cat.display_order ?? 0));
    setCatActive(cat.is_active);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim() || !catSlug.trim() || busy) return;
    setBusy(true);
    try {
      await saveCategory(
        {
          id: editingCategoryId ?? undefined,
          name_ar: catName,
          name_en: catNameEn,
          slug: catSlug,
          description: catDesc,
          display_order: Number(catOrder) || 0,
          is_active: catActive,
        },
        user.id
      );
      toast(editingCategoryId ? 'تم تحديث القسم بنجاح.' : 'تمت إضافة القسم بنجاح.', 'success');
      resetCategoryForm();
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ القسم.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEnsureCoreCategories = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { added, skipped } = await ensureCoreCategories(user.id);
      if (added > 0) {
        toast(`تمت إضافة ${added} من الأقسام التحريرية (وتم تخطي ${skipped} موجود مسبقاً).`, 'success');
      } else {
        toast(`جميع الأقسام التحريرية الـ ${EDITORIAL_CATEGORIES.length} موجودة مسبقاً دون تكرار.`, 'info');
      }
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر إضافة الأقسام الأساسية.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const promptDeleteCategory = async (cat: Category) => {
    try {
      const count = await countArticlesInCategory(cat.id);
      setConfirmState({
        title: `حذف قسم «${cat.name_ar}»؟`,
        description:
          count > 0
            ? `يوجد ${count} مادة مرتبطة بهذا القسم. عند الحذف ستبقى المواد محفوظة لكنها ستُفك عن هذا القسم.`
            : 'سيتم حذف القسم نهائياً من قاعدة البيانات.',
        confirmLabel: 'حذف القسم',
        destructive: true,
        onConfirm: async () => {
          await deleteCategory(cat.id, user.id);
          toast('تم حذف القسم بنجاح.', 'success');
          await loadData();
        },
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر فحص القسم.', 'error');
    }
  };

  /* ========== دوال إدارة الكتّاب وهيئة التحرير ========== */

  const startNewAuthor = (boardMember: boolean) => {
    setAuthorMode(boardMember ? 'board' : 'author');
    const boardCount = authors.filter((a) => a.is_editorial_board).length;
    setEditingAuthor({
      display_name: '',
      slug: '',
      title: boardMember ? 'محرر' : 'كاتب مساهم',
      bio: '',
      literary_biography: '',
      avatar_url: '',
      is_poet: false,
      is_featured: false,
      is_editorial_board: boardMember,
      website_url: '',
      social_links: boardMember ? { editorial_order: String(boardCount + 1) } : {},
    });
  };

  const startEditAuthor = (a: Author, boardMember: boolean) => {
    setAuthorMode(boardMember ? 'board' : 'author');
    setEditingAuthor({ ...a });
  };

  const handleAuthorAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingAuthor) return;
    setAuthorAvatarUploading(true);
    try {
      const asset = await uploadMediaFile(STORAGE_BUCKETS.authorAvatars, file, user.id, 'authors', editingAuthor.display_name || 'author');
      setEditingAuthor((prev) => (prev ? { ...prev, avatar_url: asset.public_url } : prev));
      toast('تم رفع صورة الكاتب بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر رفع الصورة.', 'error');
    } finally {
      setAuthorAvatarUploading(false);
    }
  };

  const handleSaveAuthor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAuthor?.display_name?.trim() || busy || authorAvatarUploading) return;
    setBusy(true);
    try {
      await saveAuthor(
        {
          ...editingAuthor,
          display_name: editingAuthor.display_name.trim(),
          editorial_order: editingAuthor.social_links?.editorial_order
            ? Number(editingAuthor.social_links.editorial_order)
            : undefined,
        },
        user.id
      );
      toast('تم حفظ بيانات الكاتب بنجاح.', 'success');
      setEditingAuthor(null);
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ بيانات الكاتب.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReorderBoardMember = async (member: Author, direction: -1 | 1) => {
    const board = authors
      .filter((a) => a.is_editorial_board)
      .sort((a, b) => getEditorialOrder(a) - getEditorialOrder(b));
    const idx = board.findIndex((m) => m.id === member.id);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= board.length || busy) return;

    const swapped = [...board];
    [swapped[idx], swapped[targetIdx]] = [swapped[targetIdx], swapped[idx]];

    setBusy(true);
    try {
      await Promise.all(
        swapped.map((m, orderIdx) =>
          saveAuthor(
            {
              ...m,
              display_name: m.display_name,
              editorial_order: orderIdx + 1,
            },
            user.id
          )
        )
      );
      toast('تم تحديث ترتيب هيئة التحرير.', 'success');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تغيير الترتيب.', 'error');
    } finally {
      setBusy(false);
    }
  };

  /* ========== دوال إدارة الوسائط ========== */

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || busy) return;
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

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast('تم نسخ رابط الملف.', 'success');
    } catch {
      toast('تعذّر نسخ الرابط.', 'error');
    }
  };

  /* ========== تعريف التبويبات ========== */

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean }> = [
    { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
    { id: 'articles', label: 'المقالات', icon: FileText },
    { id: 'categories', label: 'الأقسام', icon: FolderKanban, adminOnly: true },
    { id: 'authors', label: 'الكتّاب', icon: Users, adminOnly: true },
    { id: 'editorial-board', label: 'هيئة التحرير', icon: Award, adminOnly: true },
    { id: 'users', label: 'المستخدمون', icon: ShieldCheck, adminOnly: true },
    { id: 'submissions', label: 'الطلبات', icon: UserCheck, adminOnly: true },
    { id: 'emails', label: 'سجل البريد', icon: Mail, adminOnly: true },
    { id: 'comments', label: 'التعليقات', icon: MessageSquare, adminOnly: true },
    { id: 'media', label: 'الوسائط', icon: Upload, adminOnly: true },
    { id: 'audit-logs', label: 'سجل التدقيق', icon: History, adminOnly: true },
    { id: 'settings', label: 'الإعدادات', icon: Settings, adminOnly: true },
  ];

  const visibleTabs = tabs.filter((t) => !t.adminOnly || isAdminOrFounder(role));
  const effectiveTab: AdminTab = visibleTabs.some((t) => t.id === tab) ? tab : 'overview';
  const filteredArticles =
    articleFilter === 'all' ? articles : articles.filter((a) => a.status === articleFilter);
  const editorialBoard = authors
    .filter((a) => a.is_editorial_board)
    .sort((a, b) => getEditorialOrder(a) - getEditorialOrder(b));
  const activeTabError = sectionErrors[effectiveTab];
  const dashboardTitle =
    role === 'editor'
      ? 'لوحة المحرر'
      : role === 'contributor'
      ? 'لوحة الكاتب'
      : 'لوحة إدارة المساحة';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 animate-soft-enter">
      {/* Header Bar */}
      <div className="ios-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-accent">{roleLabel(role)}</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">{dashboardTitle}</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="ios-tap min-h-[40px] px-4 rounded-full bg-surface-subtle hover:bg-line text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('articles');
              setEditingArticle('new');
            }}
            className="ios-tap min-h-[40px] px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>مادة جديدة</span>
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Navigation */}
        <aside className="lg:col-span-3">
          <nav
            aria-label="أقسام لوحة الإدارة"
            className="ios-card p-2 flex lg:flex-col gap-1 overflow-x-auto no-scrollbar"
          >
            {visibleTabs.map(({ id, label, icon: Icon }) => {
              const active = effectiveTab === id;
              const hasErr = Boolean(sectionErrors[id]);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    setEditingArticle(null);
                    setEditingAuthor(null);
                  }}
                  className={`ios-tap min-h-[42px] px-3.5 rounded-xl text-sm font-medium inline-flex items-center justify-between gap-2.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-accent text-white'
                      : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </span>
                  {hasErr && (
                    <AlertTriangle
                      className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white' : 'text-amber-500'}`}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Panel */}
        <div className="lg:col-span-9 space-y-5 min-w-0">
          {activeTabError && (
            <div className="ios-card p-4 border border-amber-500/30 bg-amber-500/5 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{activeTabError}</span>
              </div>
              <button type="button" onClick={loadData} className="underline font-semibold shrink-0 cursor-pointer">
                إعادة المحاولة
              </button>
            </div>
          )}

          {/* محرر المقال */}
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
          ) : editingAuthor ? (
            /* محرر الكاتب / عضو هيئة التحرير */
            <form onSubmit={handleSaveAuthor} className="ios-card-lg p-6 sm:p-8 space-y-6 animate-soft-enter">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-ink">
                  {editingAuthor.id
                    ? authorMode === 'board'
                      ? 'تعديل عضو هيئة التحرير'
                      : 'تعديل بيانات الكاتب'
                    : authorMode === 'board'
                    ? 'إضافة عضو إلى هيئة التحرير'
                    : 'إضافة كاتب جديد'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingAuthor(null)}
                  className="p-2 rounded-full bg-surface-subtle text-ink-muted hover:text-ink cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="w-20 h-20 rounded-full bg-surface-subtle overflow-hidden flex items-center justify-center text-2xl font-bold text-ink shrink-0">
                  {editingAuthor.avatar_url ? (
                    <img
                      src={editingAuthor.avatar_url}
                      alt={editingAuthor.display_name || ''}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    (editingAuthor.display_name || 'ك').slice(0, 1)
                  )}
                </div>
                <div className="space-y-2 flex-1 min-w-[200px]">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={authorAvatarUploading}
                      onClick={() => authorFileInputRef.current?.click()}
                      className="ios-tap px-4 py-2 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{authorAvatarUploading ? 'جارٍ الرفع...' : 'رفع صورة'}</span>
                    </button>
                    <input
                      ref={authorFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={handleAuthorAvatarChange}
                      className="sr-only"
                    />
                  </div>
                  <input
                    type="url"
                    dir="ltr"
                    value={editingAuthor.avatar_url ?? ''}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, avatar_url: e.target.value })}
                    placeholder="أو الصق رابط الصورة https://..."
                    className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">الاسم الكامل *</label>
                  <input
                    required
                    value={editingAuthor.display_name ?? ''}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, display_name: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">الصفة أو المنصب</label>
                  <input
                    value={editingAuthor.title ?? ''}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, title: e.target.value })}
                    placeholder="مثال: رئيس التحرير / كاتب وباحث"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">المعرّف (slug اختياري)</label>
                  <input
                    dir="ltr"
                    value={editingAuthor.slug ?? ''}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, slug: e.target.value })}
                    placeholder="mustafa-nazim"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">الموقع الشخصي (اختياري)</label>
                  <input
                    type="url"
                    dir="ltr"
                    value={editingAuthor.website_url ?? ''}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, website_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted">نبذة مختصرة</label>
                <textarea
                  rows={3}
                  value={editingAuthor.bio ?? ''}
                  onChange={(e) => setEditingAuthor({ ...editingAuthor, bio: e.target.value })}
                  className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted">السيرة الأدبية أو الأكاديمية الكاملة</label>
                <textarea
                  rows={4}
                  value={editingAuthor.literary_biography ?? ''}
                  onChange={(e) => setEditingAuthor({ ...editingAuthor, literary_biography: e.target.value })}
                  className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                />
              </div>

              <div className="flex flex-wrap gap-5 pt-2 hairline-t text-sm text-ink-secondary">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingAuthor.is_editorial_board)}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, is_editorial_board: e.target.checked })}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>عضو في هيئة التحرير</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingAuthor.is_poet)}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, is_poet: e.target.checked })}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>شاعر</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingAuthor.is_featured)}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, is_featured: e.target.checked })}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>كاتب مميز</span>
                </label>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={busy || authorAvatarUploading}
                  className="ios-tap min-h-[44px] px-7 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'جارٍ الحفظ...' : 'حفظ البيانات'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingAuthor(null)}
                  className="min-h-[44px] px-5 rounded-full bg-surface-subtle text-sm text-ink-secondary cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          ) : effectiveTab === 'overview' ? (
            /* 1. الرئيسية والإحصائيات */
            <div className="space-y-6">
              <section className="ios-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-base sm:text-lg font-bold text-ink">إجراءات النشر السريع</h2>
                  <p className="text-xs text-ink-muted">
                    {categories.length < EDITORIAL_CATEGORIES.length
                      ? `يتوفر حالياً ${categories.length} قسماً في قاعدة البيانات. يمكنك تجهيز جميع الأقسام الـ ${EDITORIAL_CATEGORIES.length} بنقرة واحدة.`
                      : 'جميع الأقسام التحريرية جاهزة. يمكنك البدء بكتابة ونشر مادة جديدة مباشرة.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {isAdminOrFounder(role) && categories.length < EDITORIAL_CATEGORIES.length && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleEnsureCoreCategories}
                      className="ios-tap px-4 min-h-[40px] rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>تجهيز الأقسام التحريرية ({EDITORIAL_CATEGORIES.length})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('articles');
                      setEditingArticle('new');
                    }}
                    className="ios-tap px-5 min-h-[40px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>مادة جديدة</span>
                  </button>
                </div>
              </section>

              {stats ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                  {[
                    { label: 'إجمالي المواد', value: stats.articlesCount },
                    { label: 'المنشورة', value: stats.publishedCount },
                    { label: 'المسودات', value: stats.draftCount },
                    { label: 'قيد المراجعة', value: stats.inReviewCount },
                    { label: 'الأقسام', value: stats.categoriesCount },
                    { label: 'الكتّاب', value: stats.authorsCount },
                    { label: 'هيئة التحرير', value: stats.editorialBoardCount },
                    { label: 'المستخدمون', value: stats.usersCount },
                    { label: 'التعليقات', value: stats.commentsCount },
                    { label: 'طلبات الكتّاب', value: stats.submissionsPendingCount },
                    { label: 'بلاغات مفتوحة', value: stats.openReportsCount },
                    { label: 'إجمالي القراءات', value: stats.totalViews },
                  ].map((k) => (
                    <div key={k.label} className="ios-card p-4 sm:p-5 space-y-1">
                      <p className="text-xs text-ink-muted">{k.label}</p>
                      <p className="text-2xl font-bold tabular-nums text-ink">
                        {formatNumber(k.value)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                  {[
                    { label: 'إجمالي المواد', value: articles.length },
                    {
                      label: 'المنشورة',
                      value: articles.filter((a) => a.status === 'published').length,
                    },
                    {
                      label: 'المسودات',
                      value: articles.filter((a) => a.status === 'draft').length,
                    },
                    {
                      label: 'قيد المراجعة',
                      value: articles.filter((a) => a.status === 'in_review').length,
                    },
                  ].map((k) => (
                    <div key={k.label} className="ios-card p-4 sm:p-5 space-y-1">
                      <p className="text-xs text-ink-muted">{k.label}</p>
                      <p className="text-2xl font-bold tabular-nums text-ink">
                        {formatNumber(k.value)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {logs.length > 0 && (
                <section className="ios-card p-5 sm:p-6 space-y-3">
                  <h2 className="text-base font-bold text-ink">أحدث النشاطات الإدارية</h2>
                  <div className="divide-y divide-[var(--border-hairline)] text-xs">
                    {logs.slice(0, 10).map((l) => (
                      <div key={l.id} className="py-2.5 flex items-center justify-between gap-4">
                        <span className="text-ink-secondary">
                          {l.action} · {l.entity_type}
                        </span>
                        <span className="text-ink-muted shrink-0">{formatArabicDate(l.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : effectiveTab === 'articles' ? (
            /* 2. المقالات والمحتوى */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar">
                  {([
                    { id: 'all', label: `الكل (${articles.length})` },
                    { id: 'published', label: 'المنشورة' },
                    { id: 'draft', label: 'المسودات' },
                    { id: 'in_review', label: 'المراجعة' },
                    { id: 'archived', label: 'المؤرشفة' },
                  ] as const).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setArticleFilter(f.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        articleFilter === f.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingArticle('new')}
                  className="ios-tap px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> إنشاء مقال أو قصيدة
                </button>
              </div>

              {filteredArticles.length === 0 ? (
                <EmptyState
                  icon={<FileText className="w-7 h-7" />}
                  title="لا توجد مواد مطابقة"
                  description="ابدأ بإنشاء مقال جديد أو قصيدة جديدة وسيُحفظ مباشرة في قاعدة البيانات."
                  actionLabel="إنشاء أول مادة"
                  onAction={() => setEditingArticle('new')}
                />
              ) : (
                <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                  {filteredArticles.map((art) => (
                    <div key={art.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        {art.cover_image_url && (
                          <img
                            src={art.cover_image_url}
                            alt={art.title}
                            referrerPolicy="no-referrer"
                            className="w-16 h-12 rounded-lg object-cover shrink-0 bg-surface-subtle"
                          />
                        )}
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs text-ink-muted">
                            <span className="font-semibold text-accent">{statusLabel(art.status)}</span>
                            {art.scheduled_at && new Date(art.scheduled_at) > new Date() ? ' · مجدول' : ''}
                            {' · '}
                            {kindLabel(art.kind)}
                            {' · '}
                            {art.category?.name_ar || 'بدون قسم'}
                            {art.author?.display_name ? ` · ${art.author.display_name}` : ''}
                          </p>
                          <p className="font-bold text-sm text-ink truncate">{art.title}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {art.status === 'published' && (
                          <Link
                            to={`/article/${art.slug}`}
                            className="p-2 rounded-full bg-surface-subtle text-ink-secondary hover:text-accent"
                            aria-label="عرض المادة"
                          >
                            <Eye className="w-4 h-4" />
                          </Link>
                        )}
                        {isEditorOrHigher(role) && art.status === 'in_review' && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await updateArticleStatus(art, 'published', user.id);
                                  toast('تم اعتماد المادة ونشرها.', 'success');
                                  await loadData();
                                } catch (err) {
                                  toast(err instanceof Error ? err.message : 'تعذّر اعتماد المادة.', 'error');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="ios-tap px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              اعتماد ونشر
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await updateArticleStatus(art, 'draft', user.id);
                                  toast('أُعيدت المادة إلى المسودات.', 'info');
                                  await loadData();
                                } catch (err) {
                                  toast(err instanceof Error ? err.message : 'تعذّر تحديث الحالة.', 'error');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="ios-tap px-3 py-1.5 rounded-full bg-surface-subtle text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
                            >
                              إعادة لمسودة
                            </button>
                          </>
                        )}
                        {(isAdminOrFounder(role)
                          ? art.status !== 'in_review'
                          : isEditorOrHigher(role) &&
                            art.status !== 'in_review' &&
                            art.status !== 'archived') && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                const nextStatus: ArticleStatus =
                                  art.status === 'published'
                                    ? 'draft'
                                    : art.status === 'archived'
                                    ? 'draft'
                                    : 'published';
                                await updateArticleStatus(art, nextStatus, user.id);
                                toast(
                                  nextStatus === 'published'
                                    ? 'تم نشر المقال.'
                                    : art.status === 'archived'
                                    ? 'تمت استعادة المادة إلى المسودات.'
                                    : 'تم إلغاء نشر المقال (تحول لمسودة).',
                                  'success'
                                );
                                await loadData();
                              } catch (err) {
                                toast(err instanceof Error ? err.message : 'تعذّر تحديث الحالة.', 'error');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="ios-tap px-3 py-1.5 rounded-full bg-surface-subtle text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
                          >
                            {art.status === 'published'
                              ? 'إلغاء النشر'
                              : art.status === 'archived'
                              ? 'استعادة لمسودة'
                              : 'نشر'}
                          </button>
                        )}
                        {isAdminOrFounder(role) && art.status !== 'archived' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await updateArticleStatus(art, 'archived', user.id);
                                toast('تمت أرشفة المادة.', 'info');
                                await loadData();
                              } catch (err) {
                                toast(err instanceof Error ? err.message : 'تعذّر أرشفة المادة.', 'error');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="ios-tap px-3 py-1.5 rounded-full bg-surface-subtle text-xs font-medium text-ink-muted hover:text-ink cursor-pointer disabled:opacity-50"
                          >
                            أرشفة
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingArticle(art)}
                          className="ios-tap px-3 py-1.5 rounded-full bg-accent-soft text-accent text-xs font-semibold cursor-pointer"
                        >
                          تعديل
                        </button>
                        {isAdminOrFounder(role) && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: `حذف «${art.title}»؟`,
                                description: 'سيتم حذف هذه المادة نهائياً مع جميع كتلها النصية ولا يمكن التراجع.',
                                confirmLabel: 'حذف نهائياً',
                                destructive: true,
                                onConfirm: async () => {
                                  await deleteArticle(art.id, user.id);
                                  toast('تم حذف المادة.', 'success');
                                  await loadData();
                                },
                              })
                            }
                            className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer"
                            aria-label="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === 'categories' ? (
            /* 3. الأقسام */
            <div className="space-y-5">
              <div className="ios-card p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-ink">إدارة الأقسام التحريرية</h2>
                  <p className="text-xs text-ink-muted">
                    يمكنك تجهيز وتفعيل الأقسام التحريرية الـ {EDITORIAL_CATEGORIES.length} المعتمدة بنقرة واحدة بدون أي تكرار أو حذف.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleEnsureCoreCategories}
                  className="ios-tap px-4 py-2 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>تجهيز الأقسام التحريرية ({EDITORIAL_CATEGORIES.length})</span>
                </button>
              </div>

              <form onSubmit={handleSaveCategory} className="ios-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">
                    {editingCategoryId ? 'تعديل القسم' : 'إضافة قسم جديد'}
                  </h3>
                  {editingCategoryId && (
                    <button type="button" onClick={resetCategoryForm} className="text-xs text-accent cursor-pointer">
                      إلغاء التعديل
                    </button>
                  )}
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <input
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="اسم القسم بالعربية *"
                    className="px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    required
                  />
                  <input
                    value={catNameEn}
                    onChange={(e) => setCatNameEn(e.target.value)}
                    placeholder="الاسم بالإنجليزية (اختياري)"
                    dir="ltr"
                    className="px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none focus:border-accent"
                  />
                  <input
                    value={catSlug}
                    onChange={(e) => setCatSlug(e.target.value)}
                    placeholder="slug (مثال: philosophy) *"
                    dir="ltr"
                    className="px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none focus:border-accent"
                    required
                  />
                  <input
                    value={catDesc}
                    onChange={(e) => setCatDesc(e.target.value)}
                    placeholder="وصف مختصر للقسم"
                    className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                  <input
                    type="number"
                    value={catOrder}
                    onChange={(e) => setCatOrder(e.target.value)}
                    placeholder="الترتيب"
                    className="px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={catActive}
                      onChange={(e) => setCatActive(e.target.checked)}
                      className="accent-[var(--brand-accent)]"
                    />
                    <span>قسم فعّال ومرئي للقرّاء</span>
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="ios-tap px-6 py-2 rounded-full bg-accent text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {editingCategoryId ? 'حفظ التعديلات' : 'إضافة القسم'}
                  </button>
                </div>
              </form>

              <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                {categories.length === 0 ? (
                  <p className="p-8 text-center text-sm text-ink-muted">لا توجد أقسام مضافة بعد.</p>
                ) : (
                  categories.map((c) => (
                    <div key={c.id} className="p-4 flex items-center justify-between gap-4">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-bold text-ink">
                          {c.name_ar}{' '}
                          {!c.is_active && (
                            <span className="text-xs font-normal text-ink-muted">(مخفي)</span>
                          )}
                        </p>
                        <p className="text-xs text-ink-muted truncate">
                          <span dir="ltr">{c.slug}</span>
                          {c.description ? ` · ${c.description}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditCategory(c)}
                          className="p-2 rounded-full text-ink-secondary hover:text-accent cursor-pointer"
                          aria-label="تعديل القسم"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => promptDeleteCategory(c)}
                          className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer"
                          aria-label="حذف القسم"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : tab === 'authors' ? (
            /* 4. الكتّاب والمؤلفين */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-ink">الكتّاب والشعراء ({authors.length})</h2>
                <button
                  type="button"
                  onClick={() => startNewAuthor(false)}
                  className="ios-tap px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> إضافة كاتب
                </button>
              </div>
              {authors.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-7 h-7" />}
                  title="لا يوجد كتّاب مضافون بعد"
                  description="أضف الكتّاب والشعراء لربطهم بالمقالات والقصائد وعرض صفحاتهم المستقلة."
                  actionLabel="إضافة أول كاتب"
                  onAction={() => startNewAuthor(false)}
                />
              ) : (
                <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                  {authors.map((a) => (
                    <div key={a.id} className="p-4 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-full bg-surface-subtle overflow-hidden flex items-center justify-center font-bold text-ink shrink-0">
                          {a.avatar_url ? (
                            <img src={a.avatar_url} alt={a.display_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          ) : (
                            a.display_name.slice(0, 1)
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ink truncate">{a.display_name}</p>
                          <p className="text-xs text-ink-muted truncate">
                            {a.title}
                            {a.is_editorial_board ? ' · هيئة التحرير' : ''}
                            {a.is_poet ? ' · شاعر' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditAuthor(a, false)}
                          className="ios-tap px-3 py-1.5 rounded-full bg-accent-soft text-accent text-xs font-semibold cursor-pointer"
                        >
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: `حذف الكاتب «${a.display_name}»؟`,
                              description: 'ستبقى مقالاته محفوظة لكنها ستُفك عن صفحة هذا الكاتب.',
                              confirmLabel: 'حذف الكاتب',
                              destructive: true,
                              onConfirm: async () => {
                                await deleteAuthor(a.id, user.id);
                                toast('تم حذف الكاتب.', 'success');
                                await loadData();
                              },
                            })
                          }
                          className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer"
                          aria-label="حذف"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === 'editorial-board' ? (
            /* 5. هيئة التحرير (على نفس جدول authors دون أي جدول جديد) */
            <div className="space-y-4">
              <div className="ios-card p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-ink">هيئة التحرير ({editorialBoard.length})</h2>
                  <p className="text-xs text-ink-muted">
                    رتّب أعضاء هيئة التحرير وأضف صورهم ومسمياتهم ونبذهم التعريفية.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startNewAuthor(true)}
                  className="ios-tap px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> إضافة عضو
                </button>
              </div>
              {editorialBoard.length === 0 ? (
                <EmptyState
                  icon={<Award className="w-7 h-7" />}
                  title="لم تُضف أسماء هيئة التحرير بعد"
                  description="أضف أعضاء هيئة التحرير ليظهروا في الصفحة الرئيسية وصفحة هيئة التحرير."
                  actionLabel="إضافة عضو هيئة تحرير"
                  onAction={() => startNewAuthor(true)}
                />
              ) : (
                <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                  {editorialBoard.map((m, idx) => (
                    <div key={m.id} className="p-4 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-full bg-surface-subtle overflow-hidden flex items-center justify-center font-bold text-ink shrink-0">
                          {m.avatar_url ? (
                            <img src={m.avatar_url} alt={m.display_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          ) : (
                            m.display_name.slice(0, 1)
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ink truncate">{m.display_name}</p>
                          <p className="text-xs text-accent truncate">{m.title}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0 || busy}
                          onClick={() => handleReorderBoardMember(m, -1)}
                          className="p-2 rounded-full bg-surface-subtle text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-30"
                          aria-label="تحريك للأعلى"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === editorialBoard.length - 1 || busy}
                          onClick={() => handleReorderBoardMember(m, 1)}
                          className="p-2 rounded-full bg-surface-subtle text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-30"
                          aria-label="تحريك للأسفل"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditAuthor(m, true)}
                          className="ios-tap px-3 py-1.5 rounded-full bg-accent-soft text-accent text-xs font-semibold cursor-pointer"
                        >
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: `إزالة «${m.display_name}» من هيئة التحرير؟`,
                              description: 'سيبقى العضو محفوظاً في قائمة الكتّاب لكنه لن يظهر ضمن هيئة التحرير.',
                              confirmLabel: 'إزالة من الهيئة',
                              destructive: false,
                              onConfirm: async () => {
                                await saveAuthor({ ...m, display_name: m.display_name, is_editorial_board: false }, user.id);
                                toast('تمت إزالة العضو من هيئة التحرير.', 'success');
                                await loadData();
                              },
                            })
                          }
                          className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer"
                          aria-label="إزالة من هيئة التحرير"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : effectiveTab === 'users' ? (
            /* 6. المستخدمون والأدوار */
            <UsersManager
              users={users}
              currentUserId={user.id}
              currentRole={role}
              initialUserId={selectedUserIdForTab}
              onRefresh={loadData}
              onConfirm={(cfg) => setConfirmState(cfg)}
            />
          ) : effectiveTab === 'submissions' ? (
            /* 7. طلبات الانضمام */
            <SubmissionsManager
              submissions={submissions}
              emailLogs={emailLogs}
              emailMigrationMissing={emailMigrationMissing}
              sendEmailOnArchive={sendEmailOnArchive}
              logs={logs}
              currentUserId={user.id}
              currentRole={role}
              initialSubmissionId={selectedSubmissionId}
              onRefresh={loadData}
              onToggleArchiveEmail={async (enabled) => {
                await updateArchiveEmailSetting(enabled, user.id);
                setSendEmailOnArchive(enabled);
              }}
              onOpenUsersTab={(targetUserId) => {
                if (targetUserId) setSelectedUserIdForTab(targetUserId);
                setTab('users');
              }}
              onConfirm={(cfg) => setConfirmState(cfg)}
            />
          ) : tab === 'emails' ? (
            /* 7.5 سجل المراسلات البريدية */
            <EmailLogsTab
              logs={emailLogs}
              submissions={submissions}
              migrationMissing={emailMigrationMissing}
              sendEmailOnArchive={sendEmailOnArchive}
              currentRole={role}
              onRefresh={loadData}
              onToggleArchiveEmail={async (enabled) => {
                await updateArchiveEmailSetting(enabled, user.id);
                setSendEmailOnArchive(enabled);
              }}
              onOpenSubmission={(subId) => {
                setSelectedSubmissionId(subId);
                setTab('submissions');
              }}
              onConfirm={(cfg) => setConfirmState(cfg)}
            />
          ) : tab === 'comments' ? (
            /* 8. التعليقات والبلاغات */
            <div className="space-y-6">
              <section className="space-y-3">
                <h2 className="text-xl font-bold text-ink">التعليقات ({comments.length})</h2>
                <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                  {comments.length === 0 ? (
                    <p className="p-8 text-center text-sm text-ink-muted">لا توجد تعليقات حالياً.</p>
                  ) : (
                    comments.map((c) => (
                      <div key={c.id} className="p-4 flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1 flex-1 min-w-[200px]">
                          <p className="text-xs text-ink-muted">
                            {c.profile?.full_name || 'عضو'} · {formatArabicDate(c.created_at)}
                            {c.is_hidden ? ' · مخفي' : ''}
                            {c.is_pinned ? ' · مثبّت' : ''}
                          </p>
                          <p className="text-sm text-ink-secondary leading-relaxed">{c.body}</p>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              await moderateComment(c.id, { is_pinned: !c.is_pinned }, user.id);
                              await loadData();
                            }}
                            className="ios-tap px-3 py-1.5 rounded-full bg-surface-subtle cursor-pointer"
                          >
                            {c.is_pinned ? 'إلغاء التثبيت' : 'تثبيت'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await moderateComment(c.id, { is_hidden: !c.is_hidden }, user.id);
                              await loadData();
                            }}
                            className="ios-tap px-3 py-1.5 rounded-full bg-surface-subtle cursor-pointer"
                          >
                            {c.is_hidden ? 'إظهار' : 'إخفاء'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: 'حذف التعليق نهائياً؟',
                                description: 'سيتم حذف هذا التعليق مع ردوده ولا يمكن التراجع.',
                                confirmLabel: 'حذف',
                                destructive: true,
                                onConfirm: async () => {
                                  await deleteAdminComment(c.id, user.id);
                                  toast('تم حذف التعليق.', 'success');
                                  await loadData();
                                },
                              })
                            }
                            className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer"
                            aria-label="حذف التعليق"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="space-y-3">
                <h2 className="text-xl font-bold text-ink">البلاغات ({reports.length})</h2>
                <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                  {reports.length === 0 ? (
                    <p className="p-8 text-center text-sm text-ink-muted">لا توجد بلاغات مفتوحة.</p>
                  ) : (
                    reports.map((r) => (
                      <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-accent">
                            {r.target_type} · {r.status}
                          </p>
                          <p className="text-sm text-ink-secondary">{r.reason}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await resolveReport(r.id, 'resolved', 'تمت المراجعة', user.id);
                            toast('تم إغلاق البلاغ.', 'success');
                            await loadData();
                          }}
                          className="ios-tap px-4 py-1.5 rounded-full bg-surface-subtle text-xs font-medium text-ink cursor-pointer"
                        >
                          تمت المعالجة
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          ) : tab === 'media' ? (
            /* 9. مكتبة الوسائط */
            <div className="space-y-5">
              <div className="ios-card p-5 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-ink">مكتبة الوسائط ({media.length})</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={uploadBucket}
                    onChange={(e) => setUploadBucket(e.target.value)}
                    className="px-3.5 py-2 rounded-full bg-canvas hairline text-xs text-ink"
                  >
                    <option value={STORAGE_BUCKETS.articleImages}>صور المقالات</option>
                    <option value={STORAGE_BUCKETS.articleCovers}>أغلفة المقالات</option>
                    <option value={STORAGE_BUCKETS.authorAvatars}>صور الكتّاب</option>
                    <option value={STORAGE_BUCKETS.podcastCovers}>أغلفة بودكاست</option>
                    <option value={STORAGE_BUCKETS.podcastAudio}>ملفات صوتية</option>
                    <option value={STORAGE_BUCKETS.videoCovers}>أغلفة فيديو</option>
                    <option value={STORAGE_BUCKETS.videos}>ملفات فيديو</option>
                  </select>
                  <label className="ios-tap px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{busy ? 'جارٍ الرفع...' : 'رفع ملف'}</span>
                    <input type="file" onChange={handleUploadMedia} disabled={busy} className="sr-only" />
                  </label>
                </div>
              </div>

              {media.length === 0 ? (
                <EmptyState
                  icon={<Upload className="w-7 h-7" />}
                  title="مكتبة الوسائط فارغة"
                  description="ارفع الصور والأغلفة والملفات الصوتية إلى حاويات Supabase Storage لاستخدامها داخل المقالات."
                />
              ) : (
                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {media.map((m) => (
                    <div key={m.id} className="ios-card p-3 space-y-2.5">
                      {m.mime_type.startsWith('image/') && m.public_url && (
                        <img
                          src={m.public_url}
                          alt={m.file_name}
                          referrerPolicy="no-referrer"
                          className="w-full aspect-[4/3] object-cover rounded-xl bg-surface-subtle"
                        />
                      )}
                      <p className="text-xs font-medium text-ink truncate">{m.file_name}</p>
                      <div className="flex items-center justify-between text-[11px] text-ink-muted">
                        <span className="truncate">{m.bucket}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          {m.public_url && (
                            <button
                              type="button"
                              onClick={() => handleCopyUrl(m.public_url!)}
                              className="inline-flex items-center gap-1 text-accent cursor-pointer"
                              aria-label="نسخ الرابط"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: 'حذف الملف من التخزين؟',
                                description: `سيتم حذف «${m.file_name}» نهائياً من Supabase Storage.`,
                                confirmLabel: 'حذف الملف',
                                destructive: true,
                                onConfirm: async () => {
                                  await deleteMediaAsset(m, user.id);
                                  toast('تم حذف الملف.', 'success');
                                  await loadData();
                                },
                              })
                            }
                            className="text-red-600 cursor-pointer"
                            aria-label="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === 'audit-logs' ? (
            /* 10. سجل التدقيق */
            <AuditLogsTab logs={logs} users={users} />
          ) : (
            /* 11. إعدادات المجلة والتواصل والصفحات الرسمية + النشرة البريدية */
            <div className="space-y-5">
              <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar max-w-full">
                {([
                  { id: 'general', label: 'عام' },
                  { id: 'contact', label: 'اتصل بنا' },
                  { id: 'about', label: 'من نحن' },
                  { id: 'policies', label: 'السياسات' },
                  { id: 'social', label: 'التواصل الاجتماعي' },
                  { id: 'seo', label: 'SEO' },
                  { id: 'newsletter', label: `النشرة (${subscribers.length})` },
                ] as const).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSettingsTab(t.id)}
                    className={`px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer ${
                      settingsTab === t.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {settingsTab === 'newsletter' ? (
                <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                  {subscribers.length === 0 ? (
                    <div className="p-8 text-center space-y-2">
                      <Mail className="w-6 h-6 text-ink-muted mx-auto" />
                      <p className="text-sm text-ink-muted">لا يوجد مشتركون في النشرة البريدية بعد.</p>
                    </div>
                  ) : (
                    subscribers.map((sub) => (
                      <div key={sub.id} className="p-4 flex items-center justify-between text-xs gap-3">
                        <span dir="ltr" className="text-ink font-medium truncate">
                          {sub.email}
                        </span>
                        <span className="text-ink-muted shrink-0">
                          {sub.status === 'active' ? 'فعّال' : 'ملغى'} · {formatArabicDate(sub.subscribed_at)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : settings ? (
                <div className="ios-card p-6 space-y-4">
                  {settingsTab === 'general' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">اسم المجلة</label>
                        <input
                          value={settings.general.site_name}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, site_name: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">النص التعريفي بالمجلة</label>
                        <input
                          value={settings.general.tagline}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, tagline: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">سطر الهوية</label>
                        <input
                          value={settings.general.identity}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, identity: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">البريد الإلكتروني الرسمي</label>
                        <input
                          type="email"
                          dir="ltr"
                          value={settings.general.contact_email}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, contact_email: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">نص حقوق النشر</label>
                        <input
                          value={settings.general.copyright}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, copyright: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                    </>
                  )}
                  {settingsTab === 'contact' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">البريد الإلكتروني الرسمي (يُعرض في كامل الموقع)</label>
                        <input
                          type="email"
                          dir="ltr"
                          value={settings.general.contact_email}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, contact_email: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">مقدمة صفحة «اتصل بنا»</label>
                        <textarea
                          rows={2}
                          value={settings.pages.contact_note}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, contact_note: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">نص بطاقة «الاستفسارات»</label>
                        <textarea
                          rows={2}
                          value={settings.pages.contact_inquiries}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, contact_inquiries: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">نص بطاقة «الاقتراحات»</label>
                        <textarea
                          rows={2}
                          value={settings.pages.contact_suggestions}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, contact_suggestions: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">نص بطاقة «الشكاوى والملاحظات»</label>
                        <textarea
                          rows={2}
                          value={settings.pages.contact_complaints}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, contact_complaints: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                    </>
                  )}
                  {settingsTab === 'about' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">النص الرئيسي في صفحة «من نحن»</label>
                        <textarea
                          rows={4}
                          value={settings.pages.about_intro}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, about_intro: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">رسالتنا</label>
                        <textarea
                          rows={3}
                          value={settings.pages.about_mission}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, about_mission: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">رؤيتنا</label>
                        <textarea
                          rows={3}
                          value={settings.pages.about_vision}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, about_vision: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                    </>
                  )}
                  {settingsTab === 'policies' && (
                    <>
                      <p className="text-xs text-ink-muted">
                        يمكنك كتابة عنوان فرعي بوضع <code>## </code> في بداية السطر مع سطر فارغ بين الأقسام.
                      </p>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">محتوى «سياسة الخصوصية»</label>
                        <textarea
                          rows={7}
                          value={settings.pages.privacy_content}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, privacy_content: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">محتوى «شروط الاستخدام»</label>
                        <textarea
                          rows={7}
                          value={settings.pages.terms_content}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, terms_content: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">محتوى «سياسة النشر»</label>
                        <textarea
                          rows={5}
                          value={settings.pages.editorial_policy_content}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, editorial_policy_content: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                    </>
                  )}
                  {settingsTab === 'seo' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">عنوان SEO الافتراضي</label>
                        <input
                          value={settings.seo.default_title}
                          onChange={(e) => setSettings({ ...settings, seo: { ...settings.seo, default_title: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">وصف SEO الافتراضي</label>
                        <textarea
                          rows={3}
                          value={settings.seo.default_description}
                          onChange={(e) => setSettings({ ...settings, seo: { ...settings.seo, default_description: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                    </>
                  )}
                  {settingsTab === 'social' && (
                    <div className="grid sm:grid-cols-2 gap-4">
                      {(['x', 'instagram', 'youtube', 'telegram', 'facebook'] as const).map((key) => (
                        <div key={key} className="space-y-1.5">
                          <label className="text-xs font-medium text-ink-muted capitalize">{key}</label>
                          <input
                            dir="ltr"
                            value={settings.social[key] ?? ''}
                            onChange={(e) =>
                              setSettings({ ...settings, social: { ...settings.social, [key]: e.target.value } })
                            }
                            placeholder="https://..."
                            className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        if (settingsTab === 'contact') {
                          await Promise.all([
                            updateSiteSettings('general', settings.general, user.id),
                            updateSiteSettings('pages', settings.pages, user.id),
                          ]);
                        } else if (settingsTab === 'about' || settingsTab === 'policies') {
                          await updateSiteSettings('pages', settings.pages, user.id);
                        } else {
                          await updateSiteSettings(settingsTab, settings[settingsTab], user.id);
                        }
                        await refreshSettings();
                        toast('تم حفظ الإعدادات بنجاح وتحديثها في كامل الموقع.', 'success');
                      } catch (err) {
                        toast(err instanceof Error ? err.message : 'تعذّر حفظ الإعدادات.', 'error');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="ios-tap min-h-[44px] px-7 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {busy ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
                  </button>
                </div>
              ) : (
                <div className="ios-card p-6 text-sm text-ink-muted">تعذّر عرض الإعدادات حالياً.</div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* In-Page Confirmation Modal */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="ios-card-lg max-w-sm w-full p-6 space-y-5 text-center animate-soft-enter">
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-ink">{confirmState.title}</h3>
              <p className="text-sm text-ink-secondary leading-relaxed">{confirmState.description}</p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={runConfirmed}
                className={`ios-tap flex-1 min-h-[44px] rounded-full text-sm font-semibold text-white cursor-pointer disabled:opacity-50 ${
                  confirmState.destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-accent hover:bg-accent-hover'
                }`}
              >
                {confirmBusy ? 'جارٍ التنفيذ...' : confirmState.confirmLabel}
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmState(null)}
                className="flex-1 min-h-[44px] rounded-full bg-surface-subtle text-sm font-medium text-ink cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
