import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  ExternalLink,
  Eye,
  Feather,
  FileCheck2,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { saveArticle } from '../../services/adminService';
import { generateSmartDraft } from '../../services/aiService';
import { mergeSourcesBlock } from '../../lib/articleLinks';
import { rememberSmartEditorArticleId } from '../../lib/adminContent';
import { formatSupabaseError } from '../../lib/supabase';
import { sanitizeUrl } from '../../lib/utils';
import {
  AI_EDITORIAL_COVER_PRESETS,
  AI_TASK_TYPE_OPTIONS,
  type AiChatMessage,
  type AiContentTaskType,
  type SmartEditorBlock,
  type SmartEditorGeneratedDraft,
  type SmartEditorSource,
} from '../../lib/aiTypes';
import { ArticleBlockRenderer } from '../articles/ArticleBlockRenderer';
import { PoemView } from '../articles/PoemView';
import type { Article, ArticleBlock, ArticleSourceItem, Author, Category } from '../../types/database';

interface SmartEditorPanelProps {
  categories: Category[];
  authors: Author[];
  onDraftSaved: (saved: Article, openInEditor?: boolean) => void;
  onOpenDraftInEditor?: (saved: Article) => void;
  onViewInDrafts?: (saved: Article) => void;
  onOpenAiSettings: () => void;
}

const QUICK_PROMPTS: Array<{ label: string; taskType: AiContentTaskType; prompt: string }> = [
  {
    label: 'مقال عن مظفر النواب',
    taskType: 'article',
    prompt: 'اكتب مقالاً أدبياً تحليلياً عن مظفر النواب وتجربته في الشعر الشعبي والفصيح وموقفه من المنفى والحرية دون نسخ قصائد كاملة محمية.',
  },
  {
    label: 'تاريخ العراق',
    taskType: 'topic_ideas',
    prompt: 'اقترح موضوعات جديدة ومعمّقة عن تاريخ العراق وذاكرته الثقافية والحضارية لقسم التاريخ والذاكرة.',
  },
  {
    label: 'دراسة عن الوجودية',
    taskType: 'study',
    prompt: 'أعد دراسة فلسفية معاصرة عن الوجودية وسؤال المعنى في الأدب العربي الحديث مع ذكر مراجع حقيقية.',
  },
  {
    label: 'قصيدة أصلية عن الوطن',
    taskType: 'poem',
    prompt: 'اكتب قصيدة أصلية جديدة بالكامل عن الوطن والحنين إلى دجلة وبغداد بلغة شعرية رصينة وصادقة.',
  },
  {
    label: 'تحقيق ثقافي',
    taskType: 'investigation',
    prompt: 'جهّز تحقيقاً ثقافياً حول أثر القراءة الرقمية والمنصات الاجتماعية في علاقة الشباب العربي بالكتاب الورقي.',
  },
  {
    label: 'سيرة شاعر عراقي',
    taskType: 'biography',
    prompt: 'اكتب سيرة أدبية وفكرية متوازنة لشاعر عراقي رائد من جيل التحديث مع أبرز محطاته ومصادر موثوقة.',
  },
  {
    label: 'ملف خاص عن شخصية تاريخية',
    taskType: 'dossier',
    prompt: 'أعد ملفاً خاصاً متعدد المحاور عن شخصية فكرية أو أدبية عربية تركت أثراً باقياً في عصر النهضة.',
  },
  {
    label: 'أفكار لقسم الأدب',
    taskType: 'topic_ideas',
    prompt: 'اقترح موضوعات جديدة ومبتكرة لقسم الأدب والرواية العربية المعاصرة.',
  },
];

function buildArticleBlocks(
  blocks: SmartEditorBlock[],
  sources: SmartEditorSource[]
): ArticleBlock[] {
  const base: ArticleBlock[] = blocks.map((b, idx) => ({
    id: `ai-blk-${idx}-${Date.now()}`,
    block_order: idx,
    block_type: b.block_type,
    content: {
      text: b.text,
      title: b.title,
      attribution: b.attribution,
      items: b.items,
      ordered: b.ordered,
    },
  }));

  const validSources: ArticleSourceItem[] = sources
    .filter((s) => s.title.trim() || s.source_name.trim())
    .map((s, idx) => ({
      id: `ai-src-${idx}-${Date.now()}`,
      source_name: s.source_name.trim() || 'مرجع',
      title: s.title.trim() || s.source_name.trim(),
      url: sanitizeUrl(s.url) || '',
      open_in_new_tab: true,
    }));

  return validSources.length > 0 ? mergeSourcesBlock(base, validSources) : base;
}

export function SmartEditorPanel({
  categories,
  authors,
  onDraftSaved,
  onOpenDraftInEditor,
  onViewInDrafts,
  onOpenAiSettings,
}: SmartEditorPanelProps) {
  const { user, role } = useAuth();
  const { toast } = useToast();

  const [taskType, setTaskType] = useState<AiContentTaskType>('article');
  const [prompt, setPrompt] = useState('');
  const [length, setLength] = useState<'short' | 'medium' | 'long'>('medium');
  const [preferredCategorySlug, setPreferredCategorySlug] = useState('');
  const [toneNote, setToneNote] = useState('');

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastFailedMode, setLastFailedMode] = useState<'new' | 'regenerate' | 'revision' | null>(null);
  const [draft, setDraft] = useState<SmartEditorGeneratedDraft | null>(null);
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [selectedAuthorId, setSelectedAuthorId] = useState<string>('');
  const [savedDraftArticle, setSavedDraftArticle] = useState<Article | null>(null);
  const [history, setHistory] = useState<AiChatMessage[]>([]);
  const [revisionPrompt, setRevisionPrompt] = useState('');
  const [includeArchive, setIncludeArchive] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!generating) {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [generating]);

  const categoryBySlug = useMemo(
    () => new Map(categories.map((c) => [c.slug, c])),
    [categories]
  );

  // Double guard on client side (primary enforcement is strictly server-side)
  if (role !== 'founder') {
    return (
      <div className="admin-glass-panel p-6 text-center space-y-2">
        <ShieldCheck className="w-7 h-7 mx-auto text-rose-600" />
        <h2 className="text-base font-bold text-ink">أداة مخصصة للمؤسس الأعلى فقط</h2>
        <p className="text-xs text-ink-muted">
          لا يُسمح للكتّاب أو المحررين أو المدراء الفرعيين بالوصول إلى المحرر الذكي.
        </p>
      </div>
    );
  }

  const handleResetSession = () => {
    setHistory([]);
    setDraft(null);
    setRevisionPrompt('');
    setSavedDraftArticle(null);
    setError(null);
    setSaveError(null);
    setLastFailedMode(null);
    toast('تم بدء جلسة تحرير جديدة.', 'success');
  };

  const runGeneration = async (mode: 'new' | 'regenerate' | 'revision' = 'new') => {
    const activePrompt = mode === 'revision' ? revisionPrompt.trim() : prompt.trim();
    if (activePrompt.length < 4) {
      toast(
        mode === 'revision'
          ? 'يرجى كتابة تعليمات التعديل أو المتابعة أولاً.'
          : 'يرجى كتابة الطلب التحريري أولاً.',
        'error'
      );
      return;
    }
    if (mode === 'revision' && !draft) return;

    setGenerating(true);
    setError(null);
    setSaveError(null);
    setLastFailedMode(null);
    setSavedDraftArticle(null);
    try {
      const effectiveTaskType: AiContentTaskType = mode === 'revision' ? 'revision' : taskType;
      const result = await generateSmartDraft({
        taskType: effectiveTaskType,
        prompt: activePrompt,
        length,
        categorySlug: preferredCategorySlug || undefined,
        toneNote: toneNote.trim() || undefined,
        previousTitle: mode === 'regenerate' ? draft?.title : undefined,
        currentDraft: mode === 'revision' ? draft : undefined,
        history: history.slice(-10),
        includeArchive,
        categories: categories.map((c) => ({ slug: c.slug, name_ar: c.name_ar })),
      });
      setDraft(result);
      setViewMode('edit');
      const summaryLines = [
        `تم إعداد: «${result.title}»`,
        result.subtitle ? `العنوان الفرعي: ${result.subtitle}` : '',
        result.excerpt ? `الملخص: ${result.excerpt.slice(0, 180)}` : '',
      ].filter(Boolean);
      setHistory((prev) =>
        [
          ...prev,
          { role: 'user' as const, content: activePrompt },
          { role: 'assistant' as const, content: summaryLines.join(' | ') },
        ].slice(-10)
      );
      if (mode === 'revision') setRevisionPrompt('');
      toast(
        mode === 'revision'
          ? 'تم تطبيق التعديل (غير محفوظ في قاعدة البيانات بعد) — اضغط «حفظ كمسودة» عند الانتهاء.'
          : 'تم إعداد المحتوى مبدئياً (لم يُحفظ في المسودات بعد) — راجعه ثم اضغط «حفظ كمسودة».',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر توليد المحتوى.';
      setError(msg);
      setLastFailedMode(mode);
      toast(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveAsDraft = async (openInEditor = false) => {
    if (savingRef.current || !draft) return;
    if (!user?.id) {
      const msg = 'تعذّر تحديد حساب المستخدم الحالي. يرجى تسجيل الدخول مجدداً ثم إعادة المحاولة.';
      setSaveError(msg);
      toast(msg, 'error');
      return;
    }
    if (!draft.title.trim()) {
      const msg = 'يرجى إدخال عنوان للمادة قبل الحفظ.';
      setSaveError(msg);
      toast(msg, 'error');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const matchedCat = categoryBySlug.get(draft.suggestedCategorySlug) ?? null;
      const isPoem = draft.targetKind === 'poem';
      const blocks = isPoem ? [] : buildArticleBlocks(draft.blocks, draft.sources);
      const keywordsLine =
        draft.keywords.length > 0 ? ` — الكلمات المفتاحية: ${draft.keywords.join('، ')}` : '';
      const fullSeoDesc = (draft.seoDescription || draft.excerpt || '').slice(0, 290);

      // STRICT SAFETY RULE: Always save as draft & hidden. NEVER auto-publish!
      // Passing savedDraftArticle?.id prevents creating duplicate drafts on retry/re-save.
      const saved = await saveArticle({
        id: savedDraftArticle?.id,
        title: draft.title.trim(),
        subtitle: draft.subtitle.trim(),
        excerpt: draft.excerpt.trim() || fullSeoDesc,
        cover_image_url: draft.suggestedCoverUrl.trim() || null,
        cover_caption: draft.coverCaption.trim(),
        author_id: selectedAuthorId || null,
        category_id: matchedCat?.id ?? null,
        kind: draft.targetKind,
        poetry_type: isPoem ? draft.poetryType || 'قصيدة نثر' : null,
        body_text: isPoem ? draft.poemBody : undefined,
        status: 'draft',
        is_featured: false,
        is_editors_pick: false,
        is_visible: false,
        allow_comments: true,
        seo_title: draft.seoTitle.trim() || draft.title.trim(),
        seo_description: `${fullSeoDesc}${keywordsLine}`.slice(0, 320),
        blocks,
        actorId: user.id,
        creationSource: 'smart_editor',
      });

      if (!saved?.id || saved.status !== 'draft') {
        throw new Error('لم يؤكّد الخادم حفظ المادة بحالة مسودة.');
      }

      rememberSmartEditorArticleId(saved.id);
      setSavedDraftArticle(saved);
      setSaveError(null);
      toast(
        isPoem
          ? 'تم حفظ القصيدة فعلياً في «المسودات ← القصائد» ولن تُنشر تلقائياً.'
          : 'تم حفظ المقال فعلياً في «المسودات ← المقالات» ولن يُنشر تلقائياً.',
        'success'
      );
      onDraftSaved(saved, openInEditor);
    } catch (err) {
      const msg = formatSupabaseError(
        err,
        'تعذّر حفظ المسودة في قاعدة البيانات — تم الاحتفاظ بالمحتوى على الشاشة.'
      );
      setSaveError(msg);
      toast(msg, 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const updateBlockText = (index: number, value: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.blocks];
      next[index] = { ...next[index], text: value };
      return { ...prev, blocks: next };
    });
  };

  const removeBlock = (index: number) => {
    setDraft((prev) =>
      prev ? { ...prev, blocks: prev.blocks.filter((_, i) => i !== index) } : prev
    );
  };

  const updateSource = (index: number, patch: Partial<SmartEditorSource>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.sources];
      next[index] = { ...next[index], ...patch };
      return { ...prev, sources: next };
    });
  };

  const removeSource = (index: number) => {
    setDraft((prev) =>
      prev ? { ...prev, sources: prev.sources.filter((_, i) => i !== index) } : prev
    );
  };

  const useTopicIdea = (ideaTitle: string, ideaAngle: string, catSlug: string, kind: SmartEditorGeneratedDraft['targetKind']) => {
    setTaskType(kind === 'poem' ? 'poem' : kind === 'investigation' ? 'investigation' : kind === 'dossier' ? 'dossier' : kind === 'dialogue' ? 'dialogue' : 'article');
    setPreferredCategorySlug(catSlug);
    setPrompt(`اكتب مادة متكاملة بعنوان مقترح: «${ideaTitle}». زاوية المعالجة: ${ideaAngle}`);
    setDraft(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-5">
      {/* Request Composer */}
      <section className="admin-glass-panel p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-ink flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-accent" />
              <span>المحرر الذكي للمؤسس الأعلى</span>
            </h2>
            <p className="text-xs text-ink-secondary leading-relaxed max-w-2xl">
              جهّز مقالات ودراسات وتحقيقات وسيراً أدبية وملفات خاصة وقصائد أصلية ومقترحات مواضيع.
              تُحفظ كل النتائج كمسودات فقط داخل نظام المسودات الحالي ولا تُنشر تلقائياً مطلقاً.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(history.length > 0 || draft) && (
              <button
                type="button"
                disabled={generating}
                onClick={handleResetSession}
                className="ios-tap min-h-[36px] px-3 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>بدء جلسة جديدة</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAiSettings}
              className="ios-tap min-h-[36px] px-3 rounded-xl admin-glass-subtle-btn text-xs font-medium cursor-pointer"
            >
              إعدادات المفاتيح والمزود
            </button>
          </div>
        </div>

        {/* Task Types */}
        <div className="space-y-2">
          <span className="text-xs font-semibold text-ink-secondary">نوع المادة المطلوبة</span>
          <div className="flex flex-wrap gap-2">
            {AI_TASK_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTaskType(opt.id)}
                title={opt.description}
                className={`ios-tap px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                  taskType === opt.id
                    ? 'bg-accent text-white shadow-sm'
                    : 'bg-surface/75 hairline text-ink-secondary hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Prompt Input */}
        <label className="space-y-1.5 block">
          <span className="text-xs font-semibold text-ink-secondary">اكتب طلبك التحريري</span>
          <textarea
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="مثال: اكتب مقالاً عن مظفر النواب، أو أعد دراسة فلسفية عن الوجودية، أو اكتب قصيدة أصلية عن الوطن..."
            className="w-full p-4 rounded-2xl bg-surface hairline text-sm text-ink leading-relaxed outline-none focus:border-accent resize-y"
          />
        </label>

        {/* Quick prompts */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-ink-muted ml-1">أمثلة سريعة:</span>
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.label}
              type="button"
              onClick={() => {
                setTaskType(qp.taskType);
                setPrompt(qp.prompt);
              }}
              className="px-2.5 py-1 rounded-lg bg-surface-subtle hover:bg-accent-soft text-[11px] text-ink-secondary hover:text-accent cursor-pointer transition-colors"
            >
              {qp.label}
            </button>
          ))}
        </div>

        {/* Options Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 block">
            <span className="text-xs font-medium text-ink-secondary">الطول المقترح</span>
            <select
              value={length}
              onChange={(e) => setLength(e.target.value as 'short' | 'medium' | 'long')}
              className="w-full min-h-[42px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            >
              <option value="short">مختصرة ومكثفة</option>
              <option value="medium">متوسطة متوازنة</option>
              <option value="long">مطوّلة ومعمّقة</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-xs font-medium text-ink-secondary">القسم المقترح (اختياري)</span>
            <select
              value={preferredCategorySlug}
              onChange={(e) => setPreferredCategorySlug(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            >
              <option value="">دع المحرر الذكي يختار الأنسب</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name_ar}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-xs font-medium text-ink-secondary">نبرة أو ملاحظة أسلوبية (اختياري)</span>
            <input
              type="text"
              value={toneNote}
              onChange={(e) => setToneNote(e.target.value)}
              placeholder="مثال: لغة رصينة هادئة، بدون مبالغة..."
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="space-y-1.5">
            <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={includeArchive}
                onChange={(e) => setIncludeArchive(e.target.checked)}
                className="rounded accent-[var(--brand-accent)]"
              />
              <span>الاستفادة من أرشيف المجلة المنشور</span>
            </label>
            <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
              <FileCheck2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>وضع الأمان التحريري: لا يوجد نشر تلقائي — الحفظ كمسودة فقط.</span>
            </p>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={() => runGeneration('new')}
            className="ios-tap min-h-[44px] px-6 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>
              {generating
                ? `جارٍ إعداد المحتوى... (${elapsedSec} ث)`
                : 'إنشاء المحتوى'}
            </span>
          </button>
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-start justify-between gap-3 leading-relaxed">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={() => void runGeneration(lastFailedMode ?? 'new')}
            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            إعادة المحاولة
          </button>
        </div>
      )}

      {saveError && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold">فشل حفظ المسودة في قاعدة البيانات (المحتوى محفوظ على الشاشة)</p>
              <p>{saveError}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAsDraft(false)}
            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            إعادة الحفظ
          </button>
        </div>
      )}

      {savedDraftArticle && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              تم تأكيد حفظ «{savedDraftArticle.title}» في{' '}
              {savedDraftArticle.kind === 'poem' ? 'المسودات ← القصائد' : 'المسودات ← المقالات'} كمسودة مخفية عن القرّاء.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {onViewInDrafts && (
              <button
                type="button"
                onClick={() => onViewInDrafts(savedDraftArticle)}
                className="text-xs font-bold text-emerald-800 dark:text-emerald-200 underline cursor-pointer"
              >
                عرض في المسودات
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onOpenDraftInEditor
                  ? onOpenDraftInEditor(savedDraftArticle)
                  : onDraftSaved(savedDraftArticle, true)
              }
              className="text-xs font-bold text-emerald-800 dark:text-emerald-200 underline cursor-pointer"
            >
              فتح في المحرر الكامل
            </button>
          </div>
        </div>
      )}

      {/* Generated Draft Workspace */}
      {draft && (
        <section className="admin-glass-panel p-5 sm:p-6 space-y-5 animate-soft-enter">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b admin-glass-divider">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                    savedDraftArticle
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {savedDraftArticle ? 'محفوظة في المسودات' : 'غير محفوظة في المسودات بعد'}
                </span>
                <span className="text-[11px] text-ink-muted font-mono" dir="ltr">
                  {draft.providerLabel} · {draft.modelUsed}
                </span>
                {draft.failoverUsed && (
                  <span
                    className="px-2 py-0.5 rounded-md bg-sky-500/12 text-sky-700 dark:text-sky-300 text-[10px] font-semibold"
                    title={draft.attemptedProviders?.join(' → ')}
                  >
                    تم التبديل تلقائياً لمزود احتياطي
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 rounded-xl bg-surface-subtle">
                <button
                  type="button"
                  onClick={() => setViewMode('edit')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    viewMode === 'edit' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>تعديل</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    viewMode === 'preview' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>معاينة</span>
                </button>
              </div>

              <button
                type="button"
                disabled={generating}
                onClick={() => runGeneration('regenerate')}
                className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                <span>إعادة التوليد</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveAsDraft(false)}
                className="ios-tap min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{saving ? 'جارٍ الحفظ...' : 'حفظ كمسودة'}</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveAsDraft(true)}
                className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-semibold text-accent inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{saving ? 'جارٍ الحفظ...' : 'حفظ وفتح في المحرر'}</span>
              </button>
            </div>
          </div>

          {/* Topic Ideas List (when taskType === topic_ideas or ideas returned) */}
          {draft.topicIdeas.length > 0 && (
            <div className="p-4 rounded-2xl bg-surface/65 hairline space-y-3">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-500" />
                <span>الموضوعات المقترحة ({draft.topicIdeas.length})</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {draft.topicIdeas.map((idea, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-surface hairline space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-ink">{idea.title}</p>
                      <p className="text-xs text-ink-secondary leading-relaxed">{idea.angle}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-ink-muted">
                        {categoryBySlug.get(idea.suggestedCategorySlug)?.name_ar ??
                          idea.suggestedCategorySlug}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          useTopicIdea(
                            idea.title,
                            idea.angle,
                            idea.suggestedCategorySlug,
                            idea.suggestedKind
                          )
                        }
                        className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                      >
                        اكتب مسودة لهذا الموضوع
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Follow-up revision bar (multi-turn editing) */}
          <div className="p-4 rounded-2xl bg-surface/75 hairline space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                <MessageSquarePlus className="w-4 h-4 text-accent" />
                <span>تعديل ومتابعة على المسودة الحالية</span>
              </span>
              {history.length > 0 && (
                <span className="text-[11px] text-ink-muted">
                  سياق الجلسة: {Math.floor(history.length / 2)} جولة
                </span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={revisionPrompt}
                onChange={(e) => setRevisionPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void runGeneration('revision');
                  }
                }}
                placeholder="مثال: عدّل الفقرة الثانية لتكون أعمق، اقترح عنواناً أقوى، راجع النحو والإملاء..."
                className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-surface hairline text-xs sm:text-sm text-ink outline-none focus:border-accent"
              />
              <button
                type="button"
                disabled={generating || revisionPrompt.trim().length < 4}
                onClick={() => void runGeneration('revision')}
                className="ios-tap min-h-[40px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>تطبيق التعديل</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                'اقترح عنواناً أقوى وأكثر دقة',
                'راجع النحو والإملاء وعلامات الترقيم بدقة',
                'اختصر المقدمة وكثّف الحجج دون حذف المعنى',
                'أضف محوراً ختامياً يربط الفكرة بالواقع الثقافي',
              ].map((hint) => (
                <button
                  key={hint}
                  type="button"
                  disabled={generating}
                  onClick={() => setRevisionPrompt(hint)}
                  className="px-2.5 py-1 rounded-lg bg-surface-subtle hover:bg-accent-soft text-[11px] text-ink-secondary hover:text-accent cursor-pointer transition-colors"
                >
                  {hint}
                </button>
              ))}
            </div>
          </div>

          {/* Editorial notes (proofread / critique / revision) */}
          {draft.editorialNotes && draft.editorialNotes.length > 0 && (
            <div className="p-4 rounded-2xl bg-accent-soft/55 border border-accent/25 space-y-2">
              <h3 className="text-xs font-bold text-accent flex items-center gap-1.5">
                <ClipboardCheck className="w-4 h-4" />
                <span>ملاحظات المحرر الذكي ({draft.editorialNotes.length})</span>
              </h3>
              <ul className="space-y-1.5 text-xs text-ink-secondary leading-relaxed list-disc pr-5">
                {draft.editorialNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Copyright / human review notice */}
          {draft.copyrightNotice && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              {draft.copyrightNotice}
            </div>
          )}

          {viewMode === 'preview' ? (
            /* Preview mode using the magazine's native renderers */
            <div className="max-w-3xl mx-auto p-6 sm:p-8 rounded-2xl bg-surface hairline space-y-6">
              {draft.suggestedCoverUrl && (
                <figure className="space-y-2">
                  <img
                    src={draft.suggestedCoverUrl}
                    alt={draft.coverCaption || draft.title}
                    className="w-full max-h-[380px] object-cover rounded-2xl hairline"
                  />
                  {draft.coverCaption && (
                    <figcaption className="text-xs text-ink-muted text-center">
                      {draft.coverCaption}
                    </figcaption>
                  )}
                </figure>
              )}
              <header className="space-y-2">
                <p className="text-xs font-semibold text-accent">
                  {categoryBySlug.get(draft.suggestedCategorySlug)?.name_ar ??
                    draft.suggestedCategoryName}
                  {draft.targetKind === 'poem' ? ` · ${draft.poetryType}` : ''}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink leading-snug">
                  {draft.title}
                </h1>
                {draft.subtitle && (
                  <p className="text-base text-ink-secondary leading-relaxed">{draft.subtitle}</p>
                )}
              </header>

              {draft.targetKind === 'poem' ? (
                <PoemView
                  title={draft.title}
                  body={draft.poemBody}
                  poetryType={draft.poetryType}
                  categorySlug={draft.suggestedCategorySlug}
                />
              ) : (
                <ArticleBlockRenderer
                  blocks={buildArticleBlocks(draft.blocks, draft.sources)}
                />
              )}
            </div>
          ) : (
            /* Edit Mode */
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block sm:col-span-2">
                  <span className="text-xs font-semibold text-ink-secondary">العنوان</span>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-surface hairline text-base font-bold text-ink outline-none focus:border-accent"
                  />
                </label>

                <label className="space-y-1.5 block sm:col-span-2">
                  <span className="text-xs font-semibold text-ink-secondary">العنوان الفرعي</span>
                  <input
                    type="text"
                    value={draft.subtitle}
                    onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </label>

                <label className="space-y-1.5 block sm:col-span-2">
                  <span className="text-xs font-semibold text-ink-secondary">الملخص / المقتطف</span>
                  <textarea
                    rows={2}
                    value={draft.excerpt}
                    onChange={(e) => setDraft({ ...draft, excerpt: e.target.value })}
                    className="w-full p-3.5 rounded-xl bg-surface hairline text-sm text-ink leading-relaxed outline-none focus:border-accent"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold text-ink-secondary">القسم</span>
                  <select
                    value={draft.suggestedCategorySlug}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        suggestedCategorySlug: e.target.value,
                        suggestedCategoryName:
                          categoryBySlug.get(e.target.value)?.name_ar ?? e.target.value,
                      })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.name_ar}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold text-ink-secondary">الكاتب / الشاعر (اختياري)</span>
                  <select
                    value={selectedAuthorId}
                    onChange={(e) => setSelectedAuthorId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
                  >
                    <option value="">بدون تحديد كاتب حالياً</option>
                    {authors.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.display_name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Cover image suggestion & preset selector */}
              <div className="p-4 rounded-2xl bg-surface/65 hairline space-y-3">
                <h3 className="text-xs font-bold text-ink flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-accent" />
                  <span>صورة الغلاف واقتراحات الصور الداخلية</span>
                </h3>
                {draft.coverSuggestion && (
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    <strong>تصوّر الغلاف المقترح:</strong> {draft.coverSuggestion}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 block">
                    <span className="text-[11px] text-ink-muted">رابط أو مسار صورة الغلاف</span>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.suggestedCoverUrl}
                      onChange={(e) => setDraft({ ...draft, suggestedCoverUrl: e.target.value })}
                      className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink font-mono outline-none focus:border-accent"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[11px] text-ink-muted">تعليق الصورة (Caption)</span>
                    <input
                      type="text"
                      value={draft.coverCaption}
                      onChange={(e) => setDraft({ ...draft, coverCaption: e.target.value })}
                      className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {AI_EDITORIAL_COVER_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setDraft({ ...draft, suggestedCoverUrl: preset.url })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] cursor-pointer transition-colors ${
                        draft.suggestedCoverUrl === preset.url
                          ? 'bg-accent text-white font-semibold'
                          : 'bg-surface-subtle text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                {draft.inlineImageNotes.length > 0 && (
                  <ul className="text-xs text-ink-muted list-disc pr-5 space-y-1">
                    {draft.inlineImageNotes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Poem body OR Article Blocks */}
              {draft.targetKind === 'poem' ? (
                <div className="space-y-3">
                  <label className="space-y-1.5 block max-w-xs">
                    <span className="text-xs font-semibold text-ink-secondary flex items-center gap-1.5">
                      <Feather className="w-3.5 h-3.5 text-accent" />
                      نوع القصيدة
                    </span>
                    <input
                      type="text"
                      value={draft.poetryType}
                      onChange={(e) => setDraft({ ...draft, poetryType: e.target.value })}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-semibold text-ink-secondary">نص القصيدة الأصلية</span>
                    <textarea
                      rows={12}
                      value={draft.poemBody}
                      onChange={(e) => setDraft({ ...draft, poemBody: e.target.value })}
                      className="w-full p-4 rounded-2xl bg-surface hairline font-poetry text-lg text-ink leading-[2.2] outline-none focus:border-accent resize-y"
                    />
                  </label>
                </div>
              ) : (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-ink flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-accent" />
                    <span>النص والكتل التحريرية ({draft.blocks.length})</span>
                  </h3>
                  <div className="space-y-2.5">
                    {draft.blocks.map((blk, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl bg-surface/75 hairline space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-accent">
                            {blk.block_type === 'heading2'
                              ? 'عنوان رئيسي'
                              : blk.block_type === 'heading3'
                              ? 'عنوان فرعي'
                              : blk.block_type === 'quote'
                              ? 'اقتباس'
                              : blk.block_type === 'callout'
                              ? 'ملاحظة تحريرية'
                              : blk.block_type === 'list'
                              ? 'قائمة نقاط'
                              : blk.block_type === 'divider'
                              ? 'فاصل'
                              : 'فقرة'}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeBlock(idx)}
                            aria-label="حذف الكتلة"
                            className="p-1 text-rose-600 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {blk.block_type === 'list' ? (
                          <textarea
                            rows={Math.max(2, (blk.items?.length ?? 1))}
                            value={(blk.items ?? []).join('\n')}
                            onChange={(e) => {
                              const items = e.target.value.split('\n');
                              setDraft((prev) => {
                                if (!prev) return prev;
                                const next = [...prev.blocks];
                                next[idx] = { ...next[idx], items };
                                return { ...prev, blocks: next };
                              });
                            }}
                            className="w-full p-2.5 rounded-lg bg-surface hairline text-sm text-ink leading-relaxed outline-none focus:border-accent"
                          />
                        ) : blk.block_type !== 'divider' ? (
                          <textarea
                            rows={blk.block_type.startsWith('heading') ? 1 : 3}
                            value={blk.text ?? ''}
                            onChange={(e) => updateBlockText(idx, e.target.value)}
                            className={`w-full p-2.5 rounded-lg bg-surface hairline text-ink leading-relaxed outline-none focus:border-accent ${
                              blk.block_type === 'heading2'
                                ? 'text-base font-bold'
                                : blk.block_type === 'heading3'
                                ? 'text-sm font-bold'
                                : 'text-sm'
                            }`}
                          />
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SEO Metadata */}
              <div className="p-4 rounded-2xl bg-surface/65 hairline space-y-3">
                <h3 className="text-xs font-bold text-ink">إعدادات SEO والكلمات المفتاحية</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 block">
                    <span className="text-[11px] text-ink-muted">عنوان SEO</span>
                    <input
                      type="text"
                      value={draft.seoTitle}
                      onChange={(e) => setDraft({ ...draft, seoTitle: e.target.value })}
                      className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[11px] text-ink-muted">الكلمات المفتاحية (مفصولة بفاصلة)</span>
                    <input
                      type="text"
                      value={draft.keywords.join('، ')}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          keywords: e.target.value
                            .split(/[،,]/)
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </label>
                  <label className="space-y-1 block sm:col-span-2">
                    <span className="text-[11px] text-ink-muted">وصف SEO</span>
                    <textarea
                      rows={2}
                      value={draft.seoDescription}
                      onChange={(e) => setDraft({ ...draft, seoDescription: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </label>
                </div>
              </div>

              {/* Sources & References */}
              <div className="p-4 rounded-2xl bg-surface/65 hairline space-y-3">
                <h3 className="text-xs font-bold text-ink">
                  المصادر والمراجع ({draft.sources.length}) — يُرجى التحقق البشري من كل مرجع
                </h3>
                {draft.sources.length === 0 ? (
                  <p className="text-xs text-ink-muted">لم تُضف مصادر بعد لهذه المسودة.</p>
                ) : (
                  <div className="space-y-2">
                    {draft.sources.map((src, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-surface hairline"
                      >
                        <input
                          type="text"
                          value={src.source_name}
                          onChange={(e) => updateSource(idx, { source_name: e.target.value })}
                          placeholder="اسم المصدر"
                          className="sm:col-span-3 min-h-[36px] px-2.5 rounded-lg bg-surface-subtle/50 text-xs text-ink outline-none"
                        />
                        <input
                          type="text"
                          value={src.title}
                          onChange={(e) => updateSource(idx, { title: e.target.value })}
                          placeholder="عنوان المرجع أو الكتاب"
                          className="sm:col-span-4 min-h-[36px] px-2.5 rounded-lg bg-surface-subtle/50 text-xs text-ink outline-none"
                        />
                        <input
                          type="url"
                          dir="ltr"
                          value={src.url}
                          onChange={(e) => updateSource(idx, { url: e.target.value })}
                          placeholder="https://... (اختياري)"
                          className="sm:col-span-4 min-h-[36px] px-2.5 rounded-lg bg-surface-subtle/50 text-xs text-ink font-mono outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => removeSource(idx)}
                          aria-label="حذف المصدر"
                          className="sm:col-span-1 justify-self-center p-1.5 text-rose-600 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
