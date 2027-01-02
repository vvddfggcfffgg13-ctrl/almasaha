import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Eye,
  Feather,
  Loader2,
  Pencil,
  PenLine,
  Send,
  SplitSquareHorizontal,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { supabase, isSupabaseConfigured, formatSupabaseError } from '../lib/supabase';
import { applyPageSeo } from '../lib/seo';
import { formatArabicDate, slugify } from '../lib/utils';
import {
  formatPoemMetaSubtitle,
  HEMISTICH_SEPARATOR,
  IRAQI_EXTRA_LETTERS,
  POEM_FORM_OPTIONS,
} from '../lib/poetryConfig';
import { PoemView } from '../components/articles/PoemView';

type CommunitySubtype = 'article' | 'literary_text' | 'reflection' | 'poem' | 'study';

const SUBTYPE_OPTIONS: Array<{ value: CommunitySubtype; label: string; kind: 'article' | 'poem' }> = [
  { value: 'article', label: 'مقال', kind: 'article' },
  { value: 'literary_text', label: 'نص أدبي', kind: 'article' },
  { value: 'reflection', label: 'خاطرة', kind: 'article' },
  { value: 'poem', label: 'قصيدة', kind: 'poem' },
  { value: 'study', label: 'دراسة أو بحث', kind: 'article' },
];

interface OwnPost {
  id: string;
  slug: string;
  title: string;
  body_text: string | null;
  excerpt: string | null;
  kind: string | null;
  poetry_type: string | null;
  subtitle: string | null;
  content_subtype?: string | null;
  status: string;
  published_at: string | null;
  created_at: string;
  is_user_submitted?: boolean;
}

export function CommunityPublishPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const editParam = searchParams.get('edit');

  const [posts, setPosts] = useState<OwnPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const [subtype, setSubtype] = useState<CommunitySubtype>('article');
  const [title, setTitle] = useState('');
  const [poetryType, setPoetryType] = useState('غير محدد');
  const [bodyText, setBodyText] = useState('');
  const [excerpt, setExcerpt] = useState('');

  useEffect(() => {
    applyPageSeo({
      title: 'انشر كتاباتك | مجلة المساحة',
      description: 'مساحة النشر المجتمعي للأعضاء المسجلين لنشر المقالات والنصوص الأدبية والخواطر والقصائد والدراسات.',
      path: '/publish',
      robots: 'noindex, follow',
    });
  }, []);

  const loadOwnPosts = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured || !supabase) return;
    setLoadingPosts(true);
    try {
      const { data, error } = await supabase
        .from('articles')
        .select('id, slug, title, body_text, excerpt, kind, poetry_type, subtitle, status, published_at, created_at, is_user_submitted')
        .eq('created_by', user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (!error && Array.isArray(data)) {
        setPosts(data as OwnPost[]);
      }
    } finally {
      setLoadingPosts(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadOwnPosts();
  }, [loadOwnPosts]);

  // Populate editor when ?edit=:id is passed
  useEffect(() => {
    if (!editParam || posts.length === 0) return;
    const match = posts.find((p) => p.id === editParam);
    if (match) {
      startEdit(match);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editParam, posts]);

  const startEdit = (post: OwnPost) => {
    setEditingId(post.id);
    setTitle(post.title || '');
    setBodyText(post.body_text || '');
    setExcerpt(post.excerpt || '');
    setPoetryType(post.poetry_type || 'غير محدد');
    if (post.kind === 'poem') {
      setSubtype('poem');
    } else if (
      post.content_subtype &&
      ['article', 'literary_text', 'reflection', 'study'].includes(post.content_subtype)
    ) {
      setSubtype(post.content_subtype as CommunitySubtype);
    } else {
      setSubtype('article');
    }
    setPreview(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setBodyText('');
    setExcerpt('');
    setPoetryType('غير محدد');
    setSubtype('article');
    setPreview(false);
    if (editParam) setSearchParams({});
  };

  const isPoem = subtype === 'poem';
  const activeKind = SUBTYPE_OPTIONS.find((s) => s.value === subtype)?.kind ?? 'article';

  const insertSnippet = (snippet: string) => {
    setBodyText((prev) => `${prev}${snippet}`);
  };

  const handleSave = async (targetStatus: 'draft' | 'in_review') => {
    if (!user?.id || !isSupabaseConfigured || !supabase) {
      toast('يرجى تسجيل الدخول أولاً.', 'error');
      return;
    }
    if (title.trim().length < 2) {
      toast('يرجى كتابة عنوان واضح.', 'error');
      return;
    }
    if (bodyText.trim().length < 10) {
      toast('يرجى كتابة نص العمل قبل الحفظ أو الإرسال.', 'error');
      return;
    }

    setSaving(true);
    try {
      const cleanTitle = title.trim();
      const autoExcerpt =
        excerpt.trim() ||
        bodyText
          .replace(new RegExp(HEMISTICH_SEPARATOR.replace(/[|]/g, '\\|'), 'g'), ' … ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 180);

      const subtitleStr = isPoem
        ? formatPoemMetaSubtitle({
            poetName: profile?.full_name || undefined,
            specialty:
              poetryType.includes('الشعر الشعبي') ||
              poetryType === 'الدارمي' ||
              poetryType === 'الأبوذية' ||
              poetryType === 'الزجل'
                ? 'الشعر الشعبي العراقي'
                : 'الشعر الفصيح',
          })
        : SUBTYPE_OPTIONS.find((s) => s.value === subtype)?.label || null;

      const basePayload: Record<string, unknown> = {
        title: cleanTitle,
        subtitle: subtitleStr,
        excerpt: autoExcerpt,
        body_text: bodyText,
        kind: activeKind,
        poetry_type: isPoem ? (poetryType || 'غير محدد') : null,
        status: targetStatus,
        is_user_submitted: true,
        is_featured: false,
        is_editors_pick: false,
        is_visible: false,
      };

      if (editingId) {
        let res = await supabase
          .from('articles')
          .update({ ...basePayload, content_subtype: subtype })
          .eq('id', editingId)
          .eq('created_by', user.id)
          .select('id')
          .single();

        if (res.error && String(res.error.message || '').includes('content_subtype')) {
          res = await supabase
            .from('articles')
            .update(basePayload)
            .eq('id', editingId)
            .eq('created_by', user.id)
            .select('id')
            .single();
        }
        if (res.error) throw res.error;
        toast(
          targetStatus === 'in_review'
            ? 'تم تحديث العمل وإرساله للمراجعة التحريرية.'
            : 'تم حفظ المسودة بنجاح.',
          'success'
        );
      } else {
        const slugBase = slugify(cleanTitle) || 'member-post';
        const slug = `${slugBase}-${Date.now().toString(36)}`;
        let res = await supabase
          .from('articles')
          .insert({
            ...basePayload,
            content_subtype: subtype,
            slug,
            created_by: user.id,
            blocks: [],
          })
          .select('id')
          .single();

        if (res.error && String(res.error.message || '').includes('content_subtype')) {
          res = await supabase
            .from('articles')
            .insert({
              ...basePayload,
              slug,
              created_by: user.id,
              blocks: [],
            })
            .select('id')
            .single();
        }
        if (res.error) throw res.error;
        toast(
          targetStatus === 'in_review'
            ? 'تم إرسال مشاركتك للمراجعة التحريرية وستظهر في ملفك بعد اعتمادها.'
            : 'تم حفظ مشاركتك كمسودة.',
          'success'
        );
      }

      resetForm();
      await loadOwnPosts();
    } catch (err) {
      toast(
        formatSupabaseError(
          err,
          'تعذّر حفظ المشاركة. تأكد من تطبيق تحديث قاعدة البيانات (022).'
        ),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!user?.id || !supabase) return;
    try {
      const { error } = await supabase
        .from('articles')
        .delete()
        .eq('id', id)
        .eq('created_by', user.id);
      if (error) throw error;
      if (editingId === id) resetForm();
      setPosts((prev) => prev.filter((p) => p.id !== id));
      toast('تم حذف المشاركة.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حذف المشاركة.'), 'error');
    }
  };

  const statusText = useMemo(
    () => (s: string) =>
      s === 'published'
        ? 'منشور'
        : s === 'in_review'
        ? 'قيد المراجعة'
        : s === 'archived'
        ? 'مؤرشف'
        : 'مسودة',
    []
  );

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
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">انشر كتاباتك في المساحة</h1>
        <p className="text-sm text-ink-secondary leading-relaxed">
          سجّل دخولك أو أنشئ حساباً لتكتب وتنشر مقالاتك ونصوصك الأدبية وخواطرك وقصائدك ودراساتك وتديرها من ملفك الشخصي.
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
            <span>{editingId ? 'تعديل مشاركتك' : 'مساحة الكتابة والنشر'}</span>
          </h1>
          <p className="text-xs sm:text-sm text-ink-secondary">
            اكتب مقالاً أو نصاً أدبياً أو خاطرة أو قصيدة أو دراسة. تُراجَع المشاركات تحريرياً قبل ظهورها للقرّاء.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPreview((p) => !p)}
          className="ios-tap h-9 px-4 rounded-full bg-surface-subtle hairline text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{preview ? 'العودة للكتابة' : 'معاينة'}</span>
        </button>
      </header>

      {preview ? (
        <article className="ios-card-lg p-6 sm:p-10 space-y-5">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink text-center">
            {title || 'عنوان العمل'}
          </h2>
          {isPoem ? (
            <PoemView
              title={title || 'عنوان القصيدة'}
              body={bodyText}
              poetryType={poetryType}
              poetName={profile?.full_name}
              showRightsNotice={false}
            />
          ) : (
            <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">
              {bodyText || 'لم يُكتب نص بعد.'}
            </div>
          )}
        </article>
      ) : (
        <section className="ios-card p-5 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-ink-muted">نوع المشاركة</label>
            <div className="flex flex-wrap gap-2">
              {SUBTYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSubtype(opt.value)}
                  className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    subtype === opt.value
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
            <div className={isPoem ? 'sm:col-span-2 space-y-1.5' : 'sm:col-span-3 space-y-1.5'}>
              <label className="text-xs font-semibold text-ink-muted">العنوان *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                spellCheck={false}
                autoCorrect="off"
                placeholder={isPoem ? 'عنوان القصيدة...' : 'عنوان المقال أو النص...'}
                className="w-full min-h-[46px] px-4 rounded-xl bg-canvas hairline text-base font-bold text-ink outline-none focus:border-accent"
              />
            </div>

            {isPoem && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink-muted">شكل القصيدة (اختياري)</label>
                <select
                  value={poetryType}
                  onChange={(e) => setPoetryType(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  {POEM_FORM_OPTIONS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {isPoem && (
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-surface-subtle hairline">
              <button
                type="button"
                onClick={() => insertSnippet(` ${HEMISTICH_SEPARATOR} `)}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-surface hairline text-xs text-ink hover:text-accent cursor-pointer"
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" />
                <span>فاصل صدر وعجز (اختياري)</span>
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
              spellCheck={!isPoem}
              autoCorrect={isPoem ? 'off' : 'on'}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              rows={12}
              placeholder={
                isPoem
                  ? 'اكتب قصيدتك كما هي دون تصحيح تلقائي...'
                  : 'اكتب نصك أو مقالك أو خاطرتك هنا...'
              }
              className={`w-full min-h-[260px] p-4 rounded-xl bg-canvas hairline text-ink outline-none focus:border-accent resize-y ${
                isPoem ? 'poem-verse text-lg leading-[2.05]' : 'text-sm sm:text-base leading-[1.9]'
              }`}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-ink-muted">مقتطف قصير (اختياري)</label>
            <input
              type="text"
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              placeholder="وصف موجز يظهر للقرّاء..."
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2">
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
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave('draft')}
                className="ios-tap h-10 px-4 rounded-full bg-surface-subtle hairline text-xs font-semibold text-ink cursor-pointer disabled:opacity-50"
              >
                حفظ مسودة
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave('in_review')}
                className="ios-tap h-10 px-5 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>{editingId ? 'حفظ وإرسال للمراجعة' : 'إرسال للنشر والمراجعة'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* User's own posts management */}
      <section className="ios-card p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-ink">مشاركاتك ({posts.length})</h2>
        {loadingPosts ? (
          <p className="text-xs text-ink-muted">جارٍ التحميل...</p>
        ) : posts.length === 0 ? (
          <p className="text-xs text-ink-muted">لم تكتب أي مشاركة بعد.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)]">
            {posts.map((post) => (
              <li key={post.id} className="py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  {post.status === 'published' ? (
                    <Link
                      to={`/article/${encodeURIComponent(post.slug)}`}
                      className="font-bold text-sm text-ink hover:text-accent truncate block"
                    >
                      {post.title}
                    </Link>
                  ) : (
                    <p className="font-bold text-sm text-ink truncate">{post.title}</p>
                  )}
                  <p className="text-[11px] text-ink-muted">
                    {post.kind === 'poem' ? post.poetry_type || 'قصيدة' : 'كتابة'} · {statusText(post.status)} · {formatArabicDate(post.published_at || post.created_at)}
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
