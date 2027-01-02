import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  ExternalLink,
  Eye,
  Feather,
  Globe,
  Image as ImageIcon,
  Loader2,
  Lock,
  Pencil,
  PenLine,
  Send,
  SplitSquareHorizontal,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { applyPageSeo } from '../lib/seo';
import { formatArabicDate } from '../lib/utils';
import {
  HEMISTICH_SEPARATOR,
  IRAQI_EXTRA_LETTERS,
} from '../lib/poetryConfig';
import { PoemView } from '../components/articles/PoemView';
import {
  createMemberPersonalPost,
  deleteMemberPersonalPost,
  fetchMemberPersonalPosts,
  MEMBER_POST_PRIVACY_LABELS,
  MEMBER_POST_TYPE_LABELS,
  updateMemberPersonalPost,
  type MemberPersonalPost,
  type MemberPostPrivacy,
  type MemberPostType,
} from '../services/memberPostsService';

const POST_TYPE_OPTIONS: Array<{ value: MemberPostType; label: string }> = [
  { value: 'post', label: MEMBER_POST_TYPE_LABELS.post },
  { value: 'reflection', label: MEMBER_POST_TYPE_LABELS.reflection },
  { value: 'literary_text', label: MEMBER_POST_TYPE_LABELS.literary_text },
  { value: 'poem', label: MEMBER_POST_TYPE_LABELS.poem },
  { value: 'personal', label: MEMBER_POST_TYPE_LABELS.personal },
];

export function CommunityPublishPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const editParam = searchParams.get('edit');

  const [posts, setPosts] = useState<MemberPersonalPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const [postType, setPostType] = useState<MemberPostType>('post');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [privacy, setPrivacy] = useState<MemberPostPrivacy>('public');

  useEffect(() => {
    applyPageSeo({
      title: 'النشر الشخصي المباشر | مجلة المساحة',
      description: 'انشر منشوراتك وخواطرك ونصوصك الأدبية وقصائدك مباشرة على ملفك الشخصي في مجتمع المساحة.',
      path: '/publish',
      robots: 'noindex, follow',
    });
  }, []);

  const loadOwnPosts = useCallback(async () => {
    if (!user?.id) return;
    setLoadingPosts(true);
    try {
      const res = await fetchMemberPersonalPosts(user.id, 60);
      setMigrationRequired(Boolean(res.migrationRequired));
      if (res.ok) {
        setPosts(res.posts);
      } else if (res.error && !res.migrationRequired) {
        toast(res.error, 'error');
      }
    } finally {
      setLoadingPosts(false);
    }
  }, [user?.id, toast]);

  useEffect(() => {
    void loadOwnPosts();
  }, [loadOwnPosts]);

  const startEdit = useCallback((post: MemberPersonalPost) => {
    setEditingId(post.id);
    setPostType(post.post_type);
    setTitle(post.title || '');
    setBody(post.body || '');
    setImageUrl(post.image_url || '');
    setPrivacy(post.privacy || 'public');
    setPreview(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (!editParam || posts.length === 0) return;
    const match = posts.find((p) => p.id === editParam);
    if (match) {
      startEdit(match);
    }
  }, [editParam, posts, startEdit]);

  const resetForm = () => {
    setEditingId(null);
    setPostType('post');
    setTitle('');
    setBody('');
    setImageUrl('');
    setPrivacy('public');
    setPreview(false);
    if (editParam) setSearchParams({});
  };

  const isPoem = postType === 'poem';

  const insertSnippet = (snippet: string) => {
    setBody((prev) => `${prev}${snippet}`);
  };

  const handlePublish = async () => {
    if (!user?.id) {
      toast('يرجى تسجيل الدخول أولاً.', 'error');
      return;
    }
    if (!body.trim()) {
      toast('يرجى كتابة نص المشاركة قبل النشر.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        const res = await updateMemberPersonalPost(editingId, user.id, {
          postType,
          title,
          body,
          imageUrl,
          privacy,
        });
        if (!res.ok) {
          toast(res.error || 'تعذّر تحديث المنشور.', 'error');
          return;
        }
        toast('تم تحديث منشورك الشخصي بنجاح.', 'success');
      } else {
        const res = await createMemberPersonalPost({
          userId: user.id,
          postType,
          title,
          body,
          imageUrl,
          privacy,
        });
        if (!res.ok) {
          if (res.migrationRequired) setMigrationRequired(true);
          toast(res.error || 'تعذّر نشر المشاركة.', 'error');
          return;
        }
        toast('تم النشر مباشرة على ملفك الشخصي.', 'success');
      }
      resetForm();
      await loadOwnPosts();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!user?.id) return;
    const res = await deleteMemberPersonalPost(id, user.id);
    if (!res.ok) {
      toast(res.error || 'تعذّر حذف المنشور.', 'error');
      return;
    }
    if (editingId === id) resetForm();
    setPosts((prev) => prev.filter((p) => p.id !== id));
    toast('تم حذف المنشور من ملفك الشخصي.', 'success');
  };

  if (authLoading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 flex items-center justify-center gap-2 text-ink-muted">
        <Loader2 className="w-5 h-5 animate-spin text-accent" />
        <span className="text-xs">جارٍ التحقق من الحساب...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4" dir="rtl">
        <div className="w-12 h-12 rounded-2xl bg-accent-soft text-accent mx-auto flex items-center justify-center">
          <PenLine className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">انشر على ملفك الشخصي</h1>
        <p className="text-sm text-ink-secondary leading-relaxed">
          سجّل دخولك أو أنشئ حساباً لتنشر منشوراتك وخواطرك ونصوصك الأدبية وقصائدك مباشرة على ملفك الشخصي وتديرها بحرية.
        </p>
        <Link
          to="/auth"
          className="ios-tap inline-flex items-center gap-2 h-11 px-7 rounded-full bg-accent text-white text-sm font-semibold hover:opacity-95"
        >
          <span>تسجيل الدخول / إنشاء حساب</span>
        </Link>
      </div>
    );
  }

  const publicProfileHref = `/member/${encodeURIComponent(profile?.username || user.id)}`;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8 animate-soft-enter" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            to="/profile"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-accent"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>العودة إلى حسابي</span>
          </Link>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink flex items-center gap-2">
            {isPoem ? <Feather className="w-6 h-6 text-accent" /> : <PenLine className="w-6 h-6 text-accent" />}
            <span>{editingId ? 'تعديل منشورك الشخصي' : 'النشر الشخصي المباشر'}</span>
          </h1>
          <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
            تُنشر مشاركاتك فوراً على ملفك الشخصي فقط، وتبقى منفصلة تماماً عن المقالات الرسمية والصفحة الرئيسية للمجلة.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to={publicProfileHref}
            className="ios-tap h-9 px-4 rounded-full bg-surface-subtle hairline text-xs font-medium text-ink hover:text-accent inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>ملفي العام</span>
          </Link>
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="ios-tap h-9 px-4 rounded-full bg-surface-subtle hairline text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{preview ? 'العودة للكتابة' : 'معاينة'}</span>
          </button>
        </div>
      </header>

      {migrationRequired && (
        <div className="ios-card p-4 border-amber-500/40 bg-amber-500/5 text-xs sm:text-sm text-amber-800 dark:text-amber-300 leading-relaxed">
          ميزة النشر الشخصي المباشر بانتظار تطبيق تحديث قاعدة البيانات (الترحيل <code>023_homepage_oneclick_personal_divans.sql</code>). بعد تطبيقه ستعمل هذه الصفحة فوراً دون الحاجة لموافقة الإدارة.
        </div>
      )}

      {preview ? (
        <article className="ios-card-lg p-6 sm:p-10 space-y-5">
          <div className="flex items-center justify-center gap-2 text-xs text-ink-muted">
            <span className="font-semibold text-accent">{MEMBER_POST_TYPE_LABELS[postType]}</span>
            <span>·</span>
            <span>{MEMBER_POST_PRIVACY_LABELS[privacy]}</span>
          </div>
          {title.trim() && (
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink text-center">
              {title.trim()}
            </h2>
          )}
          {imageUrl.trim() && (
            <img
              src={imageUrl.trim()}
              alt={title.trim() || 'صورة المنشور'}
              referrerPolicy="no-referrer"
              className="w-full max-h-96 object-cover rounded-2xl hairline"
            />
          )}
          {isPoem ? (
            <PoemView
              title={title.trim() || 'قصيدة'}
              body={body}
              poetName={profile?.full_name}
              showRightsNotice={false}
            />
          ) : (
            <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">
              {body || 'لم يُكتب نص بعد.'}
            </div>
          )}
        </article>
      ) : (
        <section className="ios-card p-5 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-ink-muted">نوع المنشور</label>
            <div className="flex flex-wrap gap-2">
              {POST_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPostType(opt.value)}
                  className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    postType === opt.value
                      ? 'bg-accent text-white'
                      : 'bg-surface-subtle hairline text-ink-secondary hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-ink-muted">العنوان (اختياري)</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                spellCheck={!isPoem}
                autoCorrect={isPoem ? 'off' : 'on'}
                placeholder={isPoem ? 'عنوان القصيدة...' : 'عنوان المنشور أو الخاطرة...'}
                className="w-full min-h-[44px] px-4 rounded-xl bg-canvas hairline text-sm sm:text-base font-bold text-ink outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink-muted">الخصوصية</label>
              <div className="grid grid-cols-2 gap-1.5 h-[44px] p-1 rounded-xl bg-surface-subtle hairline">
                <button
                  type="button"
                  onClick={() => setPrivacy('public')}
                  className={`rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    privacy === 'public' ? 'bg-surface text-accent shadow-xs' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>عام</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrivacy('followers')}
                  className={`rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    privacy === 'followers' ? 'bg-surface text-accent shadow-xs' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>للمتابعين</span>
                </button>
              </div>
            </div>
          </div>

          {isPoem && (
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-surface-subtle hairline">
              <button
                type="button"
                onClick={() => insertSnippet(` ${HEMISTICH_SEPARATOR} `)}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-surface hairline text-xs text-ink hover:text-accent cursor-pointer"
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" />
                <span>فاصل صدر وعجز</span>
              </button>
              <span className="text-[11px] text-ink-muted">حروف عراقية:</span>
              {IRAQI_EXTRA_LETTERS.map((item) => (
                <button
                  key={item.char}
                  type="button"
                  onClick={() => insertSnippet(item.char)}
                  title={item.label}
                  className="w-8 h-8 rounded-lg bg-surface hairline text-sm font-bold text-ink hover:text-accent cursor-pointer"
                >
                  {item.char}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-ink-muted">النص *</label>
            <textarea
              dir="rtl"
              lang={isPoem ? 'ar-IQ' : 'ar'}
              spellCheck={!isPoem}
              autoCorrect={isPoem ? 'off' : 'on'}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={9}
              placeholder={
                isPoem
                  ? 'اكتب قصيدتك كما هي دون تصحيح تلقائي...'
                  : 'شارك فكرتك أو خاطرتك أو نصك الأدبي مباشرة على ملفك...'
              }
              className={`w-full min-h-[210px] p-4 rounded-xl bg-canvas hairline text-ink outline-none focus:border-accent resize-y ${
                isPoem ? 'poem-verse text-lg leading-[2.05]' : 'text-sm sm:text-base leading-[1.9]'
              }`}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-ink-muted inline-flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5" />
              <span>رابط صورة (اختياري)</span>
            </label>
            <input
              type="url"
              dir="ltr"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://..."
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 rounded-full bg-surface-subtle hairline text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={saving || migrationRequired}
              onClick={() => void handlePublish()}
              className="ios-tap h-10 px-6 rounded-full bg-accent text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{editingId ? 'حفظ التعديلات' : 'نشر'}</span>
            </button>
          </div>
        </section>
      )}

      {/* User's own personal posts management */}
      <section className="ios-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">منشوراتك الشخصية ({posts.length})</h2>
          <Link to={publicProfileHref} className="text-xs font-semibold text-accent hover:underline">
            عرض في ملفي العام
          </Link>
        </div>
        {loadingPosts ? (
          <p className="text-xs text-ink-muted">جارٍ التحميل...</p>
        ) : posts.length === 0 ? (
          <p className="text-xs text-ink-muted">لم تنشر أي مشاركة شخصية بعد.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)]">
            {posts.map((post) => (
              <li key={post.id} className="py-4 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1 flex-1">
                  <p className="text-[11px] text-ink-muted flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-accent">{MEMBER_POST_TYPE_LABELS[post.post_type]}</span>
                    <span>·</span>
                    <span>{MEMBER_POST_PRIVACY_LABELS[post.privacy]}</span>
                    <span>·</span>
                    <span>{formatArabicDate(post.created_at)}</span>
                  </p>
                  {post.title && <p className="font-bold text-sm text-ink truncate">{post.title}</p>}
                  <p className="text-xs text-ink-secondary line-clamp-2 leading-relaxed whitespace-pre-line">
                    {post.body}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEdit(post)}
                    className="p-2 rounded-lg bg-surface-subtle hairline text-accent hover:opacity-85 cursor-pointer"
                    aria-label="تعديل"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(post.id)}
                    className="p-2 rounded-lg bg-surface-subtle hairline text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    aria-label="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
