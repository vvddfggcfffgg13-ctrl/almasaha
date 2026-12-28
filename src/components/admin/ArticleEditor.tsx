import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bold,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  Italic,
  Link2,
  PenLine,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatSupabaseError, STORAGE_BUCKETS } from '../../lib/supabase';
import {
  createEditorialReview,
  fetchEditorialReviews,
  saveArticle,
  uploadMediaFile,
} from '../../services/adminService';
import { fetchArticleBlocks } from '../../services/contentService';
import {
  editorialDecisionLabel,
  formatArabicDate,
  formatNumber,
  isEditorOrHigher,
  sanitizeUrl,
} from '../../lib/utils';
import {
  buildSourcesBlock,
  DEFAULT_SOURCES_HEADING,
  extractSourcesFromBlocks,
  insertLinkMarkup,
  normalizeAsciiSlug,
  wrapSelectionWithMarkup,
  type SourceReferenceItem,
} from '../../lib/articleFormatting';
import { EDITORIAL_CATEGORIES } from '../../lib/editorialCategories';
import { ArticleBlockRenderer } from '../articles/ArticleBlockRenderer';
import { PoemEditor } from './PoemEditor';
import { DraftStatusBar, type DraftSaveState } from '../ui/DraftStatusBar';
import { ImageCropModal } from './ImageCropModal';
import {
  buildDraftKey,
  deleteDraft,
  loadDraft,
  saveDraft,
  shouldRestoreDraft,
  type StoredCoverBlob,
} from '../../lib/draftStorage';
import {
  isSupportedImageFile,
  MAX_INPUT_IMAGE_BYTES,
  type ProcessedImageResult,
} from '../../lib/imageProcessor';
import type {
  Article,
  ArticleBlock,
  ArticleStatus,
  Author,
  BlockType,
  Category,
  ContentKind,
  EditorialDecision,
  EditorialReview,
} from '../../types/database';

interface ArticleDraftData {
  savedRecordId?: string | null;
  savedSlug?: string | null;
  title: string;
  subtitle: string;
  excerpt: string;
  slug: string;
  coverUrl: string;
  coverCaption: string;
  coverAltLocal: string;
  categoryId: string;
  authorId: string;
  kind: Exclude<ContentKind, 'poem'>;
  status: ArticleStatus;
  scheduledAt: string;
  isFeatured: boolean;
  isEditorsPick: boolean;
  isVisible: boolean;
  allowComments: boolean;
  seoTitle: string;
  seoDescription: string;
  focusKeywordLocal: string;
  keywordsLocal: string;
  sourcesHeading: string;
  sources: SourceReferenceItem[];
  blocks: ArticleBlock[];
}

const BLOCK_TYPE_LABELS: Array<{ type: BlockType; label: string }> = [
  { type: 'paragraph', label: 'فقرة' },
  { type: 'heading2', label: 'عنوان رئيسي' },
  { type: 'heading3', label: 'عنوان فرعي' },
  { type: 'quote', label: 'اقتباس' },
  { type: 'image', label: 'صورة' },
  { type: 'list', label: 'قائمة' },
  { type: 'poem_stanza', label: 'مقطع شعري' },
  { type: 'callout', label: 'ملاحظة' },
  { type: 'audio', label: 'صوت' },
  { type: 'video', label: 'فيديو' },
  { type: 'divider', label: 'فاصل' },
];

interface LinkModalState {
  blockIdx: number;
  start: number;
  end: number;
  label: string;
  url: string;
  error: string;
}

interface ArticleEditorProps {
  initial?: Article | null;
  categories: Category[];
  authors: Author[];
  onClose: () => void;
  onSaved: () => void;
  onSavedSilent?: () => void;
}

export function ArticleEditor({
  initial,
  categories,
  authors,
  onClose,
  onSaved,
  onSavedSilent,
}: ArticleEditorProps) {
  const { user, role } = useAuth();
  const { toast } = useToast();
  const canPublish = isEditorOrHigher(role);

  // Track server record identity across saves to prevent duplicate inserts
  const [savedRecordId, setSavedRecordId] = useState<string | null>(initial?.id ?? null);
  const [savedSlug, setSavedSlug] = useState<string>(initial?.slug ?? '');
  const [savedStatus, setSavedStatus] = useState<ArticleStatus>(initial?.status ?? 'draft');
  const [savedPublishedAt, setSavedPublishedAt] = useState<string | null>(
    initial?.published_at ?? null
  );
  const [savedUpdatedAt, setSavedUpdatedAt] = useState<string | null>(
    initial?.updated_at ?? null
  );

  // Stable draft key for the current editor session so first save never wipes/switches IndexedDB slot mid-edit
  const sessionDraftKeyRef = useRef<string>(
    buildDraftKey('article', user?.id, initial?.id ?? 'new')
  );
  const draftKey = sessionDraftKeyRef.current;

  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadingBlocks, setLoadingBlocks] = useState(Boolean(initial?.id));
  const [uploadingCover, setUploadingCover] = useState(false);
  const [inlineUploading, setInlineUploading] = useState<Record<string, boolean>>({});
  const [inlineErrors, setInlineErrors] = useState<Record<string, string>>({});

  // Publishing confirmation & post-publish direct link banner
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [publishedBanner, setPublishedBanner] = useState<{ slug: string; title: string } | null>(
    null
  );

  // Collapsible sections
  const [seoOpen, setSeoOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  // Core article fields (no max length limits)
  const [title, setTitle] = useState(initial?.title ?? '');
  const [subtitle, setSubtitle] = useState(initial?.subtitle ?? '');
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? '');
  const [slugInput, setSlugInput] = useState(initial?.slug ?? '');
  const [coverUrl, setCoverUrl] = useState(initial?.cover_image_url ?? '');
  const [coverCaption, setCoverCaption] = useState(initial?.cover_caption ?? '');
  const [coverAltLocal, setCoverAltLocal] = useState('');

  const availableAuthors = canPublish
    ? authors
    : authors.filter((a) => user?.id && a.user_id === user.id);

  const [categoryId, setCategoryId] = useState(initial?.category_id ?? categories[0]?.id ?? '');
  const [authorId, setAuthorId] = useState(
    initial?.author_id ?? (canPublish ? authors[0]?.id ?? '' : availableAuthors[0]?.id ?? '')
  );
  const [kind, setKind] = useState<Exclude<ContentKind, 'poem'>>(
    initial?.kind && initial.kind !== 'poem' ? initial.kind : 'article'
  );
  const bodyText = initial?.body_text ?? '';
  const [status, setStatus] = useState<ArticleStatus>(initial?.status ?? 'draft');
  const [scheduledAt, setScheduledAt] = useState(
    initial?.scheduled_at ? initial.scheduled_at.slice(0, 16) : ''
  );
  const [isFeatured, setIsFeatured] = useState(initial?.is_featured ?? false);
  const [isEditorsPick, setIsEditorsPick] = useState(initial?.is_editors_pick ?? false);
  const [allowComments, setAllowComments] = useState(initial?.allow_comments ?? true);
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true);

  // SEO fields (DB persisted: seoTitle, seoDescription, slugInput, coverCaption; local-draft-only: focusKeywordLocal, keywordsLocal, coverAltLocal)
  const [seoTitle, setSeoTitle] = useState(initial?.seo_title ?? '');
  const [seoDescription, setSeoDescription] = useState(initial?.seo_description ?? '');
  const [focusKeywordLocal, setFocusKeywordLocal] = useState('');
  const [keywordsLocal, setKeywordsLocal] = useState('');

  // Optional sources & references (persisted inside article_blocks as a titled `list` block — zero schema changes)
  const [sourcesHeading, setSourcesHeading] = useState(DEFAULT_SOURCES_HEADING);
  const [sources, setSources] = useState<SourceReferenceItem[]>([]);

  const [blocks, setBlocks] = useState<ArticleBlock[]>([
    {
      id: 'init-1',
      block_order: 0,
      block_type: 'paragraph',
      content: { text: initial?.body_text ?? '' },
    },
  ]);

  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const [linkModal, setLinkModal] = useState<LinkModalState | null>(null);

  const [reviews, setReviews] = useState<EditorialReview[]>([]);
  const [reviewDecision, setReviewDecision] = useState<EditorialDecision>('approved');
  const [reviewNote, setReviewNote] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Image cropping & local IndexedDB draft autosave state
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [pendingCoverBlob, setPendingCoverBlob] = useState<StoredCoverBlob | null>(null);
  const [pendingCoverPreviewUrl, setPendingCoverPreviewUrl] = useState('');
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [draftSaveState, setDraftSaveState] = useState<DraftSaveState>('idle');
  const [draftLastSavedAt, setDraftLastSavedAt] = useState<number | null>(null);
  const [draftRestoredAt, setDraftRestoredAt] = useState<number | null>(null);
  const [hasLocalDraft, setHasLocalDraft] = useState(false);
  const skipNextAutosaveRef = useRef(false);
  const draftDeletedRef = useRef(false);
  const restoredDraftAppliedRef = useRef(false);

  useEffect(() => {
    if (!pendingCoverBlob?.blob) {
      setPendingCoverPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(pendingCoverBlob.blob);
    setPendingCoverPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingCoverBlob]);

  const effectiveCoverUrl = pendingCoverPreviewUrl || coverUrl;
  const anyInlineUploading = Object.values(inlineUploading).some(Boolean);

  // Build combined blocks array including optional trailing sources block
  const effectiveBlocks = useMemo(() => {
    const srcBlock = buildSourcesBlock(sourcesHeading, sources);
    return srcBlock ? [...blocks, srcBlock] : blocks;
  }, [blocks, sourcesHeading, sources]);

  const articleStats = useMemo(() => {
    const textParts: string[] = [title, subtitle, excerpt];
    let inlineImagesCount = 0;
    for (const b of blocks) {
      if (b.block_type === 'image' && b.content.url?.trim()) inlineImagesCount += 1;
      if (b.content.text) textParts.push(b.content.text);
      if (b.content.items) textParts.push(b.content.items.join(' '));
    }
    const wordCount = textParts
      .join(' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    return {
      wordCount,
      inlineImagesCount,
      sourcesCount: sources.filter((s) => s.label.trim() || s.url.trim()).length,
    };
  }, [title, subtitle, excerpt, blocks, sources]);

  useEffect(() => {
    if (!initial?.id || initial.kind === 'poem') {
      setLoadingBlocks(false);
      return;
    }
    fetchArticleBlocks(initial.id)
      .then((loaded) => {
        if (restoredDraftAppliedRef.current) return;
        if (loaded.length > 0) {
          const split = extractSourcesFromBlocks(loaded);
          setBlocks(
            split.bodyBlocks.length > 0
              ? split.bodyBlocks
              : [{ id: 'init-1', block_order: 0, block_type: 'paragraph', content: { text: '' } }]
          );
          if (split.sources.length > 0) {
            setSourcesHeading(split.sourcesHeading);
            setSources(split.sources);
            setSourcesOpen(true);
          }
        } else if (initial.body_text) {
          setBlocks([
            {
              id: 'body-fallback',
              block_order: 0,
              block_type: 'paragraph',
              content: { text: initial.body_text },
            },
          ]);
        }
      })
      .catch(() => {
        if (!restoredDraftAppliedRef.current) {
          toast('تعذّر تحميل بعض كتل المقال، تم عرض النص البديل مؤقتاً.', 'info');
        }
      })
      .finally(() => setLoadingBlocks(false));

    fetchEditorialReviews(initial.id)
      .then(setReviews)
      .catch(() => {
        // Table may not yet have records visible to this role
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.id, initial?.body_text, initial?.kind]);

  // Restore saved article draft from IndexedDB on mount
  useEffect(() => {
    if (initial?.kind === 'poem') return;
    let active = true;
    draftDeletedRef.current = false;
    restoredDraftAppliedRef.current = false;
    setDraftHydrated(false);
    setDraftRestoredAt(null);
    setHasLocalDraft(false);

    loadDraft<ArticleDraftData>(draftKey)
      .then((stored) => {
        if (!active) return;
        const isNew = !initial?.id;
        if (stored && shouldRestoreDraft(stored.savedAt, isNew, initial?.updated_at)) {
          const d = stored.data;
          const hasBlocksText = (d.blocks ?? []).some((b) =>
            b.block_type === 'list'
              ? (b.content.items ?? []).some((x) => x.trim().length > 0)
              : Boolean(b.content.text?.trim() || b.content.url?.trim() || b.content.title?.trim())
          );
          const hasMeaningfulContent =
            Boolean(d.title?.trim()) ||
            Boolean(d.subtitle?.trim()) ||
            Boolean(d.excerpt?.trim()) ||
            Boolean(d.coverUrl?.trim()) ||
            Boolean(stored.coverImage?.blob) ||
            Boolean(d.sources?.length) ||
            hasBlocksText;

          if (hasMeaningfulContent) {
            restoredDraftAppliedRef.current = true;
            skipNextAutosaveRef.current = true;
            if (!initial?.id && d.savedRecordId) {
              setSavedRecordId(d.savedRecordId);
            }
            if (!initial?.slug && d.savedSlug) {
              setSavedSlug(d.savedSlug);
            }
            setTitle(d.title ?? '');
            setSubtitle(d.subtitle ?? '');
            setExcerpt(d.excerpt ?? '');
            setSlugInput(d.slug ?? initial?.slug ?? '');
            setCoverUrl(d.coverUrl ?? '');
            setCoverCaption(d.coverCaption ?? '');
            setCoverAltLocal(d.coverAltLocal ?? '');
            if (d.categoryId) setCategoryId(d.categoryId);
            if (d.authorId !== undefined) setAuthorId(d.authorId);
            if (d.kind) setKind(d.kind);
            if (d.status) setStatus(d.status);
            setScheduledAt(d.scheduledAt ?? '');
            if (typeof d.isFeatured === 'boolean') setIsFeatured(d.isFeatured);
            if (typeof d.isEditorsPick === 'boolean') setIsEditorsPick(d.isEditorsPick);
            if (typeof d.isVisible === 'boolean') setIsVisible(d.isVisible);
            if (typeof d.allowComments === 'boolean') setAllowComments(d.allowComments);
            setSeoTitle(d.seoTitle ?? '');
            setSeoDescription(d.seoDescription ?? '');
            setFocusKeywordLocal(d.focusKeywordLocal ?? '');
            setKeywordsLocal(d.keywordsLocal ?? '');
            if (Array.isArray(d.sources) && d.sources.length > 0) {
              setSourcesHeading(d.sourcesHeading || DEFAULT_SOURCES_HEADING);
              setSources(d.sources);
              setSourcesOpen(true);
            }
            if (Array.isArray(d.blocks) && d.blocks.length > 0) {
              setBlocks(d.blocks);
            }
            if (stored.coverImage?.blob) {
              setPendingCoverBlob(stored.coverImage);
            }
            setDraftLastSavedAt(stored.savedAt);
            setDraftRestoredAt(stored.savedAt);
            setDraftSaveState('saved');
            setHasLocalDraft(true);
            toast('تمت استعادة مسودة المقال السابقة مع جميع الحقول والصور والروابط.', 'info');
          }
        }
      })
      .finally(() => {
        if (active) setDraftHydrated(true);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  const currentDraftData = useMemo<ArticleDraftData>(
    () => ({
      savedRecordId,
      savedSlug,
      title,
      subtitle,
      excerpt,
      slug: slugInput,
      coverUrl,
      coverCaption,
      coverAltLocal,
      categoryId,
      authorId,
      kind,
      status,
      scheduledAt,
      isFeatured,
      isEditorsPick,
      isVisible,
      allowComments,
      seoTitle,
      seoDescription,
      focusKeywordLocal,
      keywordsLocal,
      sourcesHeading,
      sources,
      blocks,
    }),
    [
      savedRecordId,
      savedSlug,
      title,
      subtitle,
      excerpt,
      slugInput,
      coverUrl,
      coverCaption,
      coverAltLocal,
      categoryId,
      authorId,
      kind,
      status,
      scheduledAt,
      isFeatured,
      isEditorsPick,
      isVisible,
      allowComments,
      seoTitle,
      seoDescription,
      focusKeywordLocal,
      keywordsLocal,
      sourcesHeading,
      sources,
      blocks,
    ]
  );

  const hasUnsavedContent = useMemo(() => {
    if (pendingCoverBlob?.blob) return true;
    if (sources.some((s) => s.label.trim() || s.url.trim())) return true;
    const hasBlockText = blocks.some((b) =>
      b.block_type === 'list'
        ? (b.content.items ?? []).some((x) => x.trim().length > 0)
        : Boolean(b.content.text?.trim() || b.content.url?.trim() || b.content.title?.trim())
    );
    if (!savedRecordId) {
      return Boolean(
        title.trim() ||
          subtitle.trim() ||
          excerpt.trim() ||
          slugInput.trim() ||
          coverUrl.trim() ||
          coverCaption.trim() ||
          coverAltLocal.trim() ||
          seoTitle.trim() ||
          seoDescription.trim() ||
          focusKeywordLocal.trim() ||
          keywordsLocal.trim() ||
          hasBlockText
      );
    }
    return true;
  }, [
    pendingCoverBlob,
    sources,
    blocks,
    savedRecordId,
    title,
    subtitle,
    excerpt,
    slugInput,
    coverUrl,
    coverCaption,
    coverAltLocal,
    seoTitle,
    seoDescription,
    focusKeywordLocal,
    keywordsLocal,
  ]);

  const latestDraftRef = useRef({
    data: currentDraftData,
    coverBlob: pendingCoverBlob,
    hasContent: hasUnsavedContent,
    key: draftKey,
    ownerId: user?.id ?? 'guest',
    recordId: savedRecordId ?? 'new',
    baseUpdatedAt: savedUpdatedAt,
  });

  useEffect(() => {
    latestDraftRef.current = {
      data: currentDraftData,
      coverBlob: pendingCoverBlob,
      hasContent: hasUnsavedContent,
      key: draftKey,
      ownerId: user?.id ?? 'guest',
      recordId: savedRecordId ?? 'new',
      baseUpdatedAt: savedUpdatedAt,
    };
  }, [currentDraftData, pendingCoverBlob, hasUnsavedContent, draftKey, user?.id, savedRecordId, savedUpdatedAt]);

  const persistDraftNow = async (
    silent = false,
    overrideData?: Partial<ArticleDraftData>,
    overrideCoverBlob?: StoredCoverBlob | null
  ) => {
    const snap = latestDraftRef.current;
    if ((!snap.hasContent && !overrideData) || draftDeletedRef.current || initial?.kind === 'poem') {
      return;
    }
    if (!silent) setDraftSaveState('saving');
    const savedAt = Date.now();
    const ok = await saveDraft<ArticleDraftData>({
      key: snap.key,
      scope: 'article',
      ownerId: snap.ownerId,
      recordId: overrideData?.savedRecordId ?? snap.recordId,
      savedAt,
      baseUpdatedAt: snap.baseUpdatedAt,
      data: overrideData ? { ...snap.data, ...overrideData } : snap.data,
      coverImage: overrideCoverBlob !== undefined ? overrideCoverBlob : snap.coverBlob,
    });
    if (ok) {
      setDraftLastSavedAt(savedAt);
      setDraftSaveState('saved');
      setHasLocalDraft(true);
    } else if (!silent) {
      setDraftSaveState('unavailable');
    }
  };

  useEffect(() => {
    if (!draftHydrated || draftDeletedRef.current || initial?.kind === 'poem') return;
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }
    if (!hasUnsavedContent) return;

    const timer = window.setTimeout(() => {
      void persistDraftNow(false);
    }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftHydrated, hasUnsavedContent, currentDraftData, pendingCoverBlob]);

  useEffect(() => {
    if (!draftHydrated || initial?.kind === 'poem') return;
    const flush = () => {
      void persistDraftNow(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftHydrated]);

  const handleDiscardDraft = async () => {
    draftDeletedRef.current = true;
    restoredDraftAppliedRef.current = false;
    await deleteDraft(draftKey);
    skipNextAutosaveRef.current = true;
    setSavedRecordId(initial?.id ?? null);
    setSavedSlug(initial?.slug ?? '');
    setTitle(initial?.title ?? '');
    setSubtitle(initial?.subtitle ?? '');
    setExcerpt(initial?.excerpt ?? '');
    setSlugInput(initial?.slug ?? '');
    setCoverUrl(initial?.cover_image_url ?? '');
    setCoverCaption(initial?.cover_caption ?? '');
    setCoverAltLocal('');
    setPendingCoverBlob(null);
    setCategoryId(initial?.category_id ?? categories[0]?.id ?? '');
    setAuthorId(
      initial?.author_id ?? (canPublish ? authors[0]?.id ?? '' : availableAuthors[0]?.id ?? '')
    );
    setKind(initial?.kind && initial.kind !== 'poem' ? initial.kind : 'article');
    setStatus(initial?.status ?? 'draft');
    setScheduledAt(initial?.scheduled_at ? initial.scheduled_at.slice(0, 16) : '');
    setIsFeatured(initial?.is_featured ?? false);
    setIsEditorsPick(initial?.is_editors_pick ?? false);
    setIsVisible(initial?.is_visible ?? true);
    setAllowComments(initial?.allow_comments ?? true);
    setSeoTitle(initial?.seo_title ?? '');
    setSeoDescription(initial?.seo_description ?? '');
    setFocusKeywordLocal('');
    setKeywordsLocal('');
    setSourcesHeading(DEFAULT_SOURCES_HEADING);
    setSources([]);
    setBlocks([
      {
        id: 'init-1',
        block_order: 0,
        block_type: 'paragraph',
        content: { text: initial?.body_text ?? '' },
      },
    ]);
    setHasLocalDraft(false);
    setDraftRestoredAt(null);
    setDraftLastSavedAt(null);
    setDraftSaveState('idle');
    window.setTimeout(() => {
      draftDeletedRef.current = false;
    }, 300);
    toast('تم حذف المسودة المحلية.', 'info');
  };

  const handleAddEditorialReview = async () => {
    if (!savedRecordId || !user || !canPublish || submittingReview) return;
    setSubmittingReview(true);
    try {
      const created = await createEditorialReview(savedRecordId, user.id, reviewDecision, reviewNote);
      setReviews((prev) => [created, ...prev]);
      setReviewNote('');
      if (reviewDecision === 'changes_requested') {
        setStatus('draft');
      } else if (reviewDecision === 'rejected') {
        setStatus('archived');
      }
      toast('تم تسجيل ملاحظة المراجعة التحريرية.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ المراجعة التحريرية.'), 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  /* ========== إدارة كتل المحتوى ========== */

  const addBlock = (type: BlockType) => {
    setBlocks((prev) => [
      ...prev,
      {
        id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        block_order: prev.length,
        block_type: type,
        content: type === 'list' ? { items: [''] } : { text: '' },
      },
    ]);
  };

  const updateBlock = (idx: number, patch: Partial<ArticleBlock['content']>) => {
    setBlocks((prev) =>
      prev.map((b, i) => (i === idx ? { ...b, content: { ...b.content, ...patch } } : b))
    );
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    setBlocks((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const removeBlock = (idx: number) => {
    setBlocks((prev) => prev.filter((_, i) => i !== idx));
  };

  /* ========== شريط التنسيق وإدراج الروابط ========== */

  const applyInlineFormat = (blockIdx: number, blockKey: string, marker: '**' | '*') => {
    const el = textareaRefs.current[blockKey];
    const current = blocks[blockIdx]?.content.text ?? '';
    const start = el ? el.selectionStart : current.length;
    const end = el ? el.selectionEnd : current.length;
    const res = wrapSelectionWithMarkup(
      current,
      start,
      end,
      marker,
      marker === '**' ? 'نص عريض' : 'نص مائل'
    );
    updateBlock(blockIdx, { text: res.nextValue });
    window.requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(res.selectionStart, res.selectionEnd);
      }
    });
  };

  const openLinkModalForBlock = (blockIdx: number, blockKey: string) => {
    const el = textareaRefs.current[blockKey];
    const current = blocks[blockIdx]?.content.text ?? '';
    const start = el ? el.selectionStart : current.length;
    const end = el ? el.selectionEnd : current.length;
    const selected = current.slice(start, end);
    setLinkModal({
      blockIdx,
      start,
      end,
      label: selected,
      url: '',
      error: '',
    });
  };

  const confirmInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkModal) return;
    const trimmedUrl = linkModal.url.trim();
    if (!trimmedUrl) {
      setLinkModal({ ...linkModal, error: 'يرجى إدخال رابط خارجي (https://...) أو داخلي (/article/...).' });
      return;
    }
    const current = blocks[linkModal.blockIdx]?.content.text ?? '';
    const res = insertLinkMarkup(current, linkModal.start, linkModal.end, linkModal.label, trimmedUrl);
    if (!res) {
      setLinkModal({
        ...linkModal,
        error: 'الرابط غير صالح. استخدم https:// أو http:// أو مساراً داخلياً يبدأ بـ /.',
      });
      return;
    }
    updateBlock(linkModal.blockIdx, { text: res.nextValue });
    setLinkModal(null);
    toast('تم إدراج الرابط بنجاح.', 'success');
  };

  /* ========== رفع الصور والملفات داخل المقال ========== */

  const handleInlineMediaUpload = async (
    idx: number,
    blockKey: string,
    kindOfMedia: 'image' | 'audio',
    file: File
  ) => {
    if (!user) return;
    if (kindOfMedia === 'image') {
      if (!isSupportedImageFile(file)) {
        const msg = 'صيغة الصورة غير مدعومة. اختر JPG أو PNG أو WebP أو AVIF.';
        setInlineErrors((prev) => ({ ...prev, [blockKey]: msg }));
        toast(msg, 'error');
        return;
      }
      if (file.size > MAX_INPUT_IMAGE_BYTES) {
        const msg = 'حجم الصورة يتجاوز الحد المسموح (15MB).';
        setInlineErrors((prev) => ({ ...prev, [blockKey]: msg }));
        toast(msg, 'error');
        return;
      }
    }

    setInlineErrors((prev) => {
      const next = { ...prev };
      delete next[blockKey];
      return next;
    });
    setInlineUploading((prev) => ({ ...prev, [blockKey]: true }));

    try {
      const bucket =
        kindOfMedia === 'audio' ? STORAGE_BUCKETS.podcastAudio : STORAGE_BUCKETS.articleImages;
      const folder = kindOfMedia === 'audio' ? 'article-audio' : 'inline';
      const asset = await uploadMediaFile(bucket, file, user.id, folder, title || 'article-media');
      const uploadedUrl = asset.public_url;
      if (!uploadedUrl) {
        throw new Error('لم يُرجع التخزين رابطاً صالحاً للملف المرفوع.');
      }

      const nextBlocks: ArticleBlock[] = blocks.map((b, i) =>
        i === idx ? { ...b, content: { ...b.content, url: uploadedUrl } } : b
      );
      setBlocks(nextBlocks);
      // Persist immediately to IndexedDB draft so returning to draft never loses the uploaded URL
      await persistDraftNow(true, { blocks: nextBlocks });
      toast(
        kindOfMedia === 'audio'
          ? 'تم رفع الملف الصوتي وحفظه داخل المقال.'
          : 'تم رفع الصورة وحفظها داخل المقال.',
        'success'
      );
    } catch (err) {
      const msg = formatSupabaseError(
        err,
        kindOfMedia === 'audio'
          ? 'تعذّر رفع الملف الصوتي إلى التخزين.'
          : 'تعذّر رفع الصورة إلى التخزين.'
      );
      setInlineErrors((prev) => ({ ...prev, [blockKey]: msg }));
      toast(msg, 'error');
    } finally {
      setInlineUploading((prev) => ({ ...prev, [blockKey]: false }));
    }
  };

  /* ========== رفع صورة الغلاف ========== */

  const uploadProcessedCover = async (blobData: StoredCoverBlob): Promise<string | null> => {
    if (!user) return null;
    setUploadingCover(true);
    setSaveError(null);
    try {
      const fileToUpload = new File([blobData.blob], blobData.fileName, {
        type: blobData.mimeType || 'image/jpeg',
      });
      const asset = await uploadMediaFile(
        STORAGE_BUCKETS.articleCovers,
        fileToUpload,
        user.id,
        'covers',
        title || 'article'
      );
      if (!asset.public_url) throw new Error('لم يُرجع التخزين رابطاً صالحاً للصورة.');
      setCoverUrl(asset.public_url);
      setPendingCoverBlob(null);
      await persistDraftNow(true, { coverUrl: asset.public_url }, null);
      toast('تم رفع صورة الغلاف بنجاح.', 'success');
      return asset.public_url;
    } catch (err) {
      const msg = formatSupabaseError(
        err,
        'تعذّر رفع الغلاف الآن، لكنه محفوظ محلياً ضمن المسودة ويمكنك إعادة المحاولة.'
      );
      setSaveError(msg);
      toast(msg, 'error');
      return null;
    } finally {
      setUploadingCover(false);
    }
  };

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    if (!isSupportedImageFile(file)) {
      toast('صيغة الصورة غير مدعومة. اختر JPG أو PNG أو WebP أو AVIF.', 'error');
      return;
    }
    if (file.size > MAX_INPUT_IMAGE_BYTES) {
      toast('حجم الصورة كبير جداً. الحد الأقصى قبل المعالجة هو 15 ميجابايت.', 'error');
      return;
    }
    setCropFile(file);
  };

  const handleCropConfirm = async (result: ProcessedImageResult) => {
    setCropFile(null);
    const blobEntry: StoredCoverBlob = {
      blob: result.file,
      fileName: result.file.name,
      mimeType: result.file.type || 'image/jpeg',
    };
    setPendingCoverBlob(blobEntry);
    await persistDraftNow(true, undefined, blobEntry);
    await uploadProcessedCover(blobEntry);
  };

  /* ========== إدارة المصادر والمراجع ========== */

  const addSourceItem = () => {
    setSourcesOpen(true);
    setSources((prev) => [
      ...prev,
      { id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, label: '', url: '' },
    ]);
  };

  const updateSourceItem = (idx: number, patch: Partial<SourceReferenceItem>) => {
    setSources((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const removeSourceItem = (idx: number) => {
    setSources((prev) => prev.filter((_, i) => i !== idx));
  };

  /* ========== الحفظ والنشر ========== */

  const requestPublishOrSave = () => {
    const targetStatus: ArticleStatus = canPublish
      ? status === 'published' || status === 'archived' || status === 'in_review'
        ? status
        : 'published'
      : 'in_review';

    if (targetStatus === 'published' && savedStatus !== 'published') {
      if (title.trim().length < 3) {
        toast('يرجى إدخال عنوان المقال (3 أحرف على الأقل).', 'error');
        return;
      }
      if (anyInlineUploading || uploadingCover) {
        toast('انتظر حتى يكتمل رفع الصور/الملفات أولاً قبل النشر.', 'info');
        return;
      }
      setPublishConfirmOpen(true);
      return;
    }

    void handleSave(targetStatus);
  };

  const handleSave = async (targetStatus: ArticleStatus) => {
    if (!user || saving) return;
    setPublishConfirmOpen(false);
    setSaveError(null);

    if (uploadingCover || anyInlineUploading) {
      toast('انتظر حتى يكتمل رفع جميع الصور والملفات أولاً.', 'info');
      return;
    }
    if (title.trim().length < 3) {
      const msg = 'يرجى إدخال عنوان المقال (3 أحرف على الأقل).';
      setSaveError(msg);
      toast(msg, 'error');
      return;
    }

    const effectiveStatus: ArticleStatus =
      !canPublish && (targetStatus === 'published' || targetStatus === 'archived')
        ? 'in_review'
        : targetStatus;

    // Validate non-empty content before publishing
    if (effectiveStatus === 'published') {
      const hasBlocks = effectiveBlocks.some((b) =>
        b.block_type === 'divider'
          ? false
          : b.block_type === 'list'
          ? (b.content.items ?? []).some((x) => x.trim().length > 0)
          : Boolean(b.content.text?.trim() || b.content.url?.trim())
      );
      if (!hasBlocks) {
        const msg = 'لا يمكن نشر مقال بدون محتوى. أضف فقرة أو كتلة نصية أولاً.';
        setSaveError(msg);
        toast(msg, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      let resolvedCoverUrl = coverUrl.trim() || null;
      if (pendingCoverBlob?.blob) {
        const uploadedUrl = await uploadProcessedCover(pendingCoverBlob);
        if (!uploadedUrl) {
          setSaving(false);
          return;
        }
        resolvedCoverUrl = uploadedUrl;
      }

      const cleanSlug = slugInput.trim() ? normalizeAsciiSlug(slugInput) : savedSlug || undefined;

      const saved = await saveArticle({
        id: savedRecordId ?? undefined,
        slug: cleanSlug,
        existingPublishedAt: savedPublishedAt,
        title,
        subtitle,
        excerpt,
        cover_image_url: resolvedCoverUrl,
        cover_caption: coverCaption,
        author_id: authorId || null,
        category_id: categoryId || null,
        kind,
        poetry_type: null,
        body_text: bodyText,
        status: effectiveStatus,
        is_featured: canPublish ? isFeatured : false,
        is_editors_pick: canPublish ? isEditorsPick : false,
        is_visible: canPublish ? isVisible : false,
        allow_comments: allowComments,
        scheduled_at: canPublish ? scheduledAt || null : null,
        seo_title: seoTitle,
        seo_description: seoDescription,
        blocks: effectiveBlocks,
        actorId: user.id,
      });

      // Keep server record identity so subsequent saves UPDATE instead of creating duplicates
      setSavedRecordId(saved.id);
      setSavedSlug(saved.slug);
      setSlugInput(saved.slug);
      setSavedStatus(saved.status);
      setStatus(saved.status);
      setSavedPublishedAt(saved.published_at ?? null);
      setSavedUpdatedAt(saved.updated_at ?? null);
      if (saved.cover_image_url) {
        setCoverUrl(saved.cover_image_url);
      }

      // Roll over draft key from 'new' to saved article ID so opening 'مقال جديد' later starts clean
      const prevDraftKey = sessionDraftKeyRef.current;
      const nextDraftKey = buildDraftKey('article', user.id, saved.id);
      if (prevDraftKey !== nextDraftKey) {
        await deleteDraft(prevDraftKey);
        sessionDraftKeyRef.current = nextDraftKey;
        latestDraftRef.current = { ...latestDraftRef.current, key: nextDraftKey, recordId: saved.id };
      }

      if (effectiveStatus === 'published') {
        draftDeletedRef.current = true;
        await deleteDraft(nextDraftKey);
        setHasLocalDraft(false);
        setDraftRestoredAt(null);
        setPublishedBanner({ slug: saved.slug, title: saved.title });
        toast('تم نشر المقال بنجاح وحفظ جميع الحقول.', 'success');
        // Refresh list in background while keeping editor open so user sees direct published link
        if (onSavedSilent) onSavedSilent();
        else onSaved();
      } else {
        setPublishedBanner(null);
        await persistDraftNow(true, {
          savedRecordId: saved.id,
          savedSlug: saved.slug,
          slug: saved.slug,
          coverUrl: saved.cover_image_url ?? resolvedCoverUrl ?? '',
          status: saved.status,
        });
        toast(
          effectiveStatus === 'in_review'
            ? 'أُرسل المقال للمراجعة التحريرية وبقيت داخل المحرر.'
            : 'تم حفظ المسودة بنجاح — يمكنك متابعة الكتابة هنا دون فقدان أي بيانات.',
          'success'
        );
        // CRITICAL FIX: Refresh list silently without kicking user back to drafts list!
        onSavedSilent?.();
      }
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر حفظ المقال — تم الاحتفاظ بمسودتك المحلية بأمان.');
      setSaveError(msg);
      await persistDraftNow(true);
      toast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPublishedUrl = async () => {
    if (!publishedBanner?.slug) return;
    try {
      const fullUrl = `${window.location.origin}/article/${publishedBanner.slug}`;
      await navigator.clipboard.writeText(fullUrl);
      toast('تم نسخ رابط المقال المنشور.', 'success');
    } catch {
      toast('تعذّر نسخ الرابط.', 'error');
    }
  };

  if (initial?.kind === 'poem') {
    return (
      <PoemEditor
        initial={initial}
        categories={categories}
        authors={authors}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }

  const selectedCategoryName = categories.find((c) => c.id === categoryId)?.name_ar || 'بدون قسم';
  const primaryBtnLabel = saving
    ? 'جارٍ الحفظ...'
    : canPublish
    ? status === 'archived'
      ? 'حفظ كمؤرشف'
      : status === 'in_review'
      ? 'حفظ قيد المراجعة'
      : savedStatus === 'published'
      ? 'حفظ التعديلات'
      : 'نشر المقال'
    : 'إرسال للمراجعة';

  return (
    <div className="space-y-5 animate-soft-enter pb-24 lg:pb-6">
      {/* Top Action Bar */}
      <div className="ios-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-ink">
              {savedRecordId ? 'تحرير المقال' : 'مقال جديد'}
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-subtle text-[11px] font-medium text-ink-secondary">
              {formatNumber(articleStats.wordCount)} كلمة
            </span>
          </div>
          <p className="text-xs text-ink-muted">
            مقالات طويلة غير محدودة الطول · حفظ تلقائي مع الصور والروابط والمصادر.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="ios-tap min-h-[38px] px-4 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            {preview ? <PenLine className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{preview ? 'المحرر' : 'معاينة'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSave('draft')}
            disabled={saving || uploadingCover || anyInlineUploading}
            className="ios-tap min-h-[38px] px-4 rounded-full bg-surface-subtle text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
          >
            {savedStatus === 'published' ? 'إلغاء النشر (مسودة)' : 'حفظ مسودة'}
          </button>
          <button
            type="button"
            onClick={requestPublishOrSave}
            disabled={saving || uploadingCover || anyInlineUploading}
            className="ios-tap min-h-[38px] px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {primaryBtnLabel}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-3 text-xs text-ink-muted hover:text-ink inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>العودة</span>
          </button>
        </div>
      </div>

      {/* Published Direct Link Banner */}
      {publishedBanner && (
        <div className="ios-card p-4 sm:p-5 border border-emerald-500/35 bg-emerald-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-bold text-ink">
                تم نشر المقال بنجاح: {publishedBanner.title}
              </p>
              <p className="text-xs text-ink-secondary truncate" dir="ltr">
                {`/article/${publishedBanner.slug}`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to={`/article/${publishedBanner.slug}`}
              className="ios-tap min-h-[36px] px-4 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>فتح المقال</span>
            </Link>
            <button
              type="button"
              onClick={() => void handleCopyPublishedUrl()}
              className="ios-tap min-h-[36px] px-3.5 rounded-full bg-surface text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>نسخ الرابط</span>
            </button>
            <button
              type="button"
              onClick={onSaved}
              className="min-h-[36px] px-3 text-xs text-ink-secondary hover:text-ink underline cursor-pointer"
            >
              قائمة المقالات
            </button>
          </div>
        </div>
      )}

      {/* Explicit Save / Upload Error Banner */}
      {saveError && (
        <div className="ios-card p-4 border border-red-500/35 bg-red-500/10 flex items-start justify-between gap-3 text-xs text-red-800 dark:text-red-300">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{saveError}</p>
          </div>
          <button type="button" onClick={() => setSaveError(null)} aria-label="إغلاق التنبيه" className="cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <DraftStatusBar
        saveState={draftSaveState}
        lastSavedAt={draftLastSavedAt}
        restoredFromAt={draftRestoredAt}
        hasLocalDraft={hasLocalDraft}
        onDiscardDraft={() => void handleDiscardDraft()}
      />

      {loadingBlocks ? (
        <div className="ios-card p-10 text-center text-sm text-ink-muted">
          جارٍ تحميل محتوى المقال...
        </div>
      ) : preview ? (
        <div className="max-w-3xl mx-auto ios-card-lg p-6 sm:p-10 space-y-6">
          <h1 className="text-3xl sm:text-4xl font-bold text-ink text-center leading-tight">
            {title || 'عنوان المقال'}
          </h1>
          {subtitle && <p className="text-base text-ink-muted text-center">{subtitle}</p>}
          {excerpt && (
            <p className="text-sm text-ink-secondary text-center max-w-2xl mx-auto leading-relaxed">
              {excerpt}
            </p>
          )}
          {effectiveCoverUrl && (
            <figure className="space-y-2">
              <img
                src={effectiveCoverUrl}
                alt={coverAltLocal || title}
                referrerPolicy="no-referrer"
                className="w-full rounded-2xl aspect-[16/10] object-cover"
              />
              {coverCaption && (
                <figcaption className="text-xs text-ink-muted text-center">{coverCaption}</figcaption>
              )}
            </figure>
          )}
          <ArticleBlockRenderer blocks={effectiveBlocks} />
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Main Content Column */}
          <div className="lg:col-span-8 space-y-4 min-w-0">
            {/* Step 1: Core Info */}
            <div className="ios-card p-4 sm:p-5 space-y-3">
              <p className="text-xs font-semibold text-accent">1 · عنوان المقال والمقدمة</p>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="العنوان الرئيسي..."
                className="w-full p-3.5 rounded-xl bg-canvas hairline text-lg sm:text-2xl font-bold text-ink outline-none focus:border-accent"
              />
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="العنوان الفرعي (اختياري)..."
                className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
              <textarea
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                rows={2}
                placeholder="مقتطف / ملخص المقال..."
                className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed outline-none focus:border-accent"
              />
            </div>

            {/* Step 2: Content Blocks */}
            <div className="space-y-3">
              <div className="px-1 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-accent">
                  2 · متن المقال والوسائط والروابط
                </p>
                <span className="text-[11px] text-ink-muted">
                  حدّد أي نص لإضافة خط عريض أو مائل أو رابط
                </span>
              </div>

              {blocks.map((block, idx) => {
                const blockKey = block.id || `idx-${idx}`;
                const isUploadingThis = Boolean(inlineUploading[blockKey]);
                const errThis = inlineErrors[blockKey];
                const safeInlineUrl = sanitizeUrl(block.content.url);
                const supportsRichToolbar =
                  block.block_type === 'paragraph' ||
                  block.block_type === 'quote' ||
                  block.block_type === 'callout';

                return (
                  <div key={blockKey} className="ios-card p-4 space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                      <span className="font-semibold text-accent">
                        {BLOCK_TYPE_LABELS.find((l) => l.type === block.block_type)?.label}
                      </span>
                      <div className="flex items-center gap-1">
                        {supportsRichToolbar && (
                          <div className="flex items-center gap-0.5 ml-2 pl-2 border-l border-[var(--border-hairline)]">
                            <button
                              type="button"
                              onClick={() => applyInlineFormat(idx, blockKey, '**')}
                              className="p-1.5 rounded-lg hover:bg-surface-subtle hover:text-ink cursor-pointer"
                              title="خط عريض"
                              aria-label="خط عريض"
                            >
                              <Bold className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => applyInlineFormat(idx, blockKey, '*')}
                              className="p-1.5 rounded-lg hover:bg-surface-subtle hover:text-ink cursor-pointer"
                              title="خط مائل"
                              aria-label="خط مائل"
                            >
                              <Italic className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openLinkModalForBlock(idx, blockKey)}
                              className="px-2 py-1 rounded-lg hover:bg-surface-subtle text-accent inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                              title="إدراج رابط داخلي أو خارجي"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              <span>رابط</span>
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => moveBlock(idx, -1)}
                          className="p-1.5 hover:text-ink cursor-pointer"
                          aria-label="لأعلى"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveBlock(idx, 1)}
                          className="p-1.5 hover:text-ink cursor-pointer"
                          aria-label="لأسفل"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBlock(idx)}
                          className="p-1.5 hover:text-red-600 cursor-pointer"
                          aria-label="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {block.block_type === 'divider' ? (
                      <div className="h-px bg-line my-2" />
                    ) : block.block_type === 'image' ? (
                      <div className="space-y-3">
                        {safeInlineUrl && (
                          <div className="relative rounded-xl overflow-hidden bg-surface-subtle">
                            <img
                              src={safeInlineUrl}
                              alt={block.content.alt || block.content.caption || 'صورة داخل المقال'}
                              referrerPolicy="no-referrer"
                              className="w-full max-h-72 object-contain bg-surface-subtle"
                            />
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <label className="ios-tap min-h-[38px] px-4 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {isUploadingThis
                                ? 'جارٍ رفع الصورة...'
                                : safeInlineUrl
                                ? 'استبدال الصورة'
                                : 'رفع صورة من الجهاز'}
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/avif"
                              disabled={isUploadingThis}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) void handleInlineMediaUpload(idx, blockKey, 'image', file);
                              }}
                              className="sr-only"
                            />
                          </label>
                          {safeInlineUrl && (
                            <button
                              type="button"
                              disabled={isUploadingThis}
                              onClick={() => updateBlock(idx, { url: '' })}
                              className="ios-tap min-h-[38px] px-3.5 rounded-full bg-red-500/10 text-red-700 dark:text-red-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف الصورة</span>
                            </button>
                          )}
                        </div>
                        {errThis && (
                          <p className="text-xs text-red-700 dark:text-red-400">{errThis}</p>
                        )}
                        <input
                          type="url"
                          dir="ltr"
                          value={block.content.url ?? ''}
                          onChange={(e) => updateBlock(idx, { url: e.target.value })}
                          placeholder="أو الصق رابط الصورة https://..."
                          className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none"
                        />
                        <div className="grid sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={block.content.alt ?? ''}
                            onChange={(e) => updateBlock(idx, { alt: e.target.value })}
                            placeholder="النص البديل للصورة (ALT) — يُحفظ في قاعدة البيانات"
                            className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                          />
                          <input
                            type="text"
                            value={block.content.caption ?? ''}
                            onChange={(e) => updateBlock(idx, { caption: e.target.value })}
                            placeholder="التعليق التوضيحي أسفل الصورة..."
                            className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                          />
                        </div>
                      </div>
                    ) : block.block_type === 'audio' ? (
                      <div className="space-y-2.5">
                        <input
                          type="text"
                          value={block.content.title ?? ''}
                          onChange={(e) => updateBlock(idx, { title: e.target.value })}
                          placeholder="عنوان المقطع الصوتي (اختياري)..."
                          className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                        />
                        <div className="flex flex-wrap gap-2">
                          <label className="ios-tap min-h-[38px] px-4 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {isUploadingThis ? 'جارٍ رفع الملف الصوتي...' : 'رفع ملف صوتي (MP3/M4A/WAV)'}
                            </span>
                            <input
                              type="file"
                              accept="audio/*"
                              disabled={isUploadingThis}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) void handleInlineMediaUpload(idx, blockKey, 'audio', file);
                              }}
                              className="sr-only"
                            />
                          </label>
                        </div>
                        {errThis && (
                          <p className="text-xs text-red-700 dark:text-red-400">{errThis}</p>
                        )}
                        <input
                          type="url"
                          dir="ltr"
                          value={block.content.url ?? ''}
                          onChange={(e) => updateBlock(idx, { url: e.target.value })}
                          placeholder="أو الصق رابط الصوت المباشر https://..."
                          className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none"
                        />
                        {safeInlineUrl && (
                          <audio controls src={safeInlineUrl} className="w-full" preload="metadata" />
                        )}
                        <input
                          type="text"
                          value={block.content.caption ?? ''}
                          onChange={(e) => updateBlock(idx, { caption: e.target.value })}
                          placeholder="وصف المقطع الصوتي..."
                          className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                        />
                      </div>
                    ) : block.block_type === 'video' ? (
                      <div className="space-y-2">
                        <input
                          type="url"
                          dir="ltr"
                          value={block.content.url ?? ''}
                          onChange={(e) => updateBlock(idx, { url: e.target.value })}
                          placeholder="رابط فيديو YouTube أو Vimeo أو MP4..."
                          className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none"
                        />
                        <input
                          type="text"
                          value={block.content.caption ?? ''}
                          onChange={(e) => updateBlock(idx, { caption: e.target.value })}
                          placeholder="التعليق التوضيحي..."
                          className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                        />
                      </div>
                    ) : block.block_type === 'list' ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <input
                            type="text"
                            value={block.content.title ?? ''}
                            onChange={(e) => updateBlock(idx, { title: e.target.value })}
                            placeholder="عنوان القائمة (اختياري)..."
                            className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                          />
                          <label className="flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(block.content.ordered)}
                              onChange={(e) => updateBlock(idx, { ordered: e.target.checked })}
                              className="accent-[var(--brand-accent)]"
                            />
                            <span>مرقّمة</span>
                          </label>
                        </div>
                        <textarea
                          rows={4}
                          value={(block.content.items ?? []).join('\n')}
                          onChange={(e) => updateBlock(idx, { items: e.target.value.split('\n') })}
                          placeholder="عنصر في كل سطر (يمكن استخدام [اسم الرابط](https://...))..."
                          className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none leading-relaxed"
                        />
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {block.block_type === 'callout' && (
                          <input
                            type="text"
                            value={block.content.title ?? ''}
                            onChange={(e) => updateBlock(idx, { title: e.target.value })}
                            placeholder="عنوان الملاحظة..."
                            className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                          />
                        )}
                        <textarea
                          ref={(el) => {
                            textareaRefs.current[blockKey] = el;
                          }}
                          rows={
                            block.block_type === 'heading2' || block.block_type === 'heading3'
                              ? 2
                              : 5
                          }
                          value={block.content.text ?? ''}
                          onChange={(e) => updateBlock(idx, { text: e.target.value })}
                          placeholder={
                            block.block_type === 'heading2'
                              ? 'عنوان رئيسي داخل المقال...'
                              : block.block_type === 'heading3'
                              ? 'عنوان فرعي داخل المقال...'
                              : 'اكتب النص... (لا يوجد حد أقصى لعدد الكلمات)'
                          }
                          className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed outline-none focus:border-accent"
                        />
                        {block.block_type === 'quote' && (
                          <input
                            type="text"
                            value={block.content.attribution ?? ''}
                            onChange={(e) => updateBlock(idx, { attribution: e.target.value })}
                            placeholder="القائل أو المصدر..."
                            className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Add Block Bar */}
              <div className="ios-card p-4 flex flex-wrap gap-2">
                {BLOCK_TYPE_LABELS.map((b) => (
                  <button
                    key={b.type}
                    type="button"
                    onClick={() => addBlock(b.type)}
                    className="ios-tap px-3 py-1.5 rounded-full bg-surface-subtle hover:bg-line text-xs font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-accent" /> {b.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Step 3: Optional Sources & References */}
            <div className="ios-card overflow-hidden">
              <button
                type="button"
                onClick={() => setSourcesOpen((v) => !v)}
                className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-right cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <BookOpen className="w-4 h-4 text-accent shrink-0" />
                  <span className="text-sm font-bold text-ink">
                    3 · المصادر والمراجع (اختياري)
                  </span>
                  {articleStats.sourcesCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-accent-soft text-accent text-[11px] font-semibold">
                      {articleStats.sourcesCount}
                    </span>
                  )}
                </div>
                {sourcesOpen ? (
                  <ChevronUp className="w-4 h-4 text-ink-muted shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-ink-muted shrink-0" />
                )}
              </button>

              {sourcesOpen && (
                <div className="px-4 sm:px-5 pb-5 space-y-3 border-t border-[var(--border-hairline)] pt-4">
                  <div className="space-y-1">
                    <label className="text-xs text-ink-muted">عنوان قسم المصادر في نهاية المقال</label>
                    <input
                      type="text"
                      value={sourcesHeading}
                      onChange={(e) => setSourcesHeading(e.target.value)}
                      placeholder="المصادر والمراجع"
                      className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </div>
                  <div className="space-y-2.5">
                    {sources.map((src, idx) => (
                      <div key={src.id} className="p-3 rounded-xl bg-canvas hairline space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-ink-muted">
                          <span>مصدر #{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() => removeSourceItem(idx)}
                            className="text-red-600 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> حذف
                          </button>
                        </div>
                        <input
                          type="text"
                          value={src.label}
                          onChange={(e) => updateSourceItem(idx, { label: e.target.value })}
                          placeholder="اسم المصدر أو عنوان الدراسة أو الكتاب..."
                          className="w-full px-3 py-2 rounded-lg bg-surface hairline text-xs text-ink outline-none"
                        />
                        <input
                          type="url"
                          dir="ltr"
                          value={src.url}
                          onChange={(e) => updateSourceItem(idx, { url: e.target.value })}
                          placeholder="الرابط (اختياري): https://... أو /article/..."
                          className="w-full px-3 py-2 rounded-lg bg-surface hairline text-xs text-ink text-right outline-none"
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={addSourceItem}
                    className="ios-tap min-h-[38px] px-4 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> إضافة مصدر أو مرجع
                  </button>
                  <p className="text-[11px] text-ink-muted">
                    تُحفظ المصادر ضمن كتل المقال الحالية دون أي تعديل على قاعدة البيانات، وتظهر قابلة للنقر في نهاية المقال.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Settings Sidebar Column */}
          <aside className="lg:col-span-4 space-y-4 min-w-0">
            {/* Publish Settings */}
            <div className="ios-card p-5 space-y-4">
              <h3 className="text-sm font-bold text-ink">إعدادات النشر</h3>
              <div className="space-y-1">
                <label className="text-xs text-ink-muted">نوع المادة</label>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as Exclude<ContentKind, 'poem'>)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="article">مقال</option>
                  <option value="dialogue">حوار</option>
                  <option value="investigation">دراسة / بحث</option>
                  <option value="dossier">ملف خاص</option>
                </select>
                <p className="text-[11px] text-ink-muted">
                  لتحرير أو نشر قصيدة، استخدم قسم «القصائد» ومحرر الشعر المستقل.
                </p>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-ink-muted">القسم</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="">بدون قسم</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_ar}
                    </option>
                  ))}
                </select>
                {categories.length === 0 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    لا توجد أقسام بعد. أغلق المحرر واضغط «تجهيز الأقسام التحريرية ({EDITORIAL_CATEGORIES.length})» في لوحة الإدارة.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <label className="text-xs text-ink-muted">الكاتب</label>
                <select
                  value={authorId}
                  onChange={(e) => setAuthorId(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="">{canPublish ? 'هيئة التحرير' : 'بدون ملف كاتب مرتبط'}</option>
                  {availableAuthors.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.display_name}
                    </option>
                  ))}
                </select>
                {!canPublish && availableAuthors.length === 0 && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    حسابك غير مرتبط بملف كاتب بعد؛ يمكنك إرسال المسودة للمراجعة وستقوم الإدارة بربط ملفك قبل النشر.
                  </p>
                )}
              </div>
              {canPublish && (
                <>
                  <div className="space-y-1">
                    <label className="text-xs text-ink-muted">الحالة</label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ArticleStatus)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                    >
                      <option value="draft">مسودة</option>
                      <option value="in_review">قيد المراجعة</option>
                      <option value="published">منشور</option>
                      <option value="archived">مؤرشف</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-ink-muted">جدولة النشر (اختياري)</label>
                    <input
                      type="datetime-local"
                      dir="ltr"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                    />
                  </div>
                </>
              )}
              <div className="space-y-2.5 pt-3 hairline-t text-xs text-ink-secondary">
                {canPublish && (
                  <>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isFeatured}
                        onChange={(e) => setIsFeatured(e.target.checked)}
                        className="accent-[var(--brand-accent)]"
                      />
                      <span>مقال افتتاحي مميز</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isEditorsPick}
                        onChange={(e) => setIsEditorsPick(e.target.checked)}
                        className="accent-[var(--brand-accent)]"
                      />
                      <span>ضمن المقالات المختارة</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isVisible}
                        onChange={(e) => setIsVisible(e.target.checked)}
                        className="accent-[var(--brand-accent)]"
                      />
                      <span>مرئي للقرّاء</span>
                    </label>
                  </>
                )}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowComments}
                    onChange={(e) => setAllowComments(e.target.checked)}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>تفعيل التعليقات</span>
                </label>
              </div>
            </div>

            {/* Cover Image */}
            <div className="ios-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-ink">صورة الغلاف</h3>
              {effectiveCoverUrl && (
                <div className="relative rounded-xl overflow-hidden bg-surface-subtle">
                  <img
                    src={effectiveCoverUrl}
                    alt={coverAltLocal || 'غلاف المقال'}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-[16/10] object-cover"
                  />
                </div>
              )}
              {pendingCoverBlob && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-amber-800 dark:text-amber-300 font-medium">
                    محفوظة محلياً ولم تُرفع بعد
                  </span>
                  <button
                    type="button"
                    disabled={uploadingCover}
                    onClick={() => void uploadProcessedCover(pendingCoverBlob)}
                    className="px-2.5 py-1 rounded-full bg-amber-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    رفع الآن
                  </button>
                </div>
              )}
              <input
                type="url"
                dir="ltr"
                value={coverUrl}
                onChange={(e) => {
                  setCoverUrl(e.target.value);
                  if (e.target.value.trim()) setPendingCoverBlob(null);
                }}
                placeholder="https://..."
                className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <label className="ios-tap flex-1 min-h-[40px] rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {uploadingCover
                      ? 'جارٍ الرفع...'
                      : effectiveCoverUrl
                      ? 'استبدال الصورة'
                      : 'رفع صورة من الجهاز'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    onChange={handleCoverUpload}
                    disabled={uploadingCover}
                    className="sr-only"
                  />
                </label>
                {effectiveCoverUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoverUrl('');
                      setPendingCoverBlob(null);
                    }}
                    disabled={uploadingCover}
                    className="ios-tap min-h-[40px] px-3.5 rounded-full bg-red-500/10 text-red-700 dark:text-red-400 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    aria-label="حذف صورة الغلاف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <input
                type="text"
                value={coverCaption}
                onChange={(e) => setCoverCaption(e.target.value)}
                placeholder="وصف / تعليق صورة الغلاف..."
                className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
              />
            </div>

            {/* Step 4: Collapsible SEO Section */}
            <div className="ios-card overflow-hidden">
              <button
                type="button"
                onClick={() => setSeoOpen((v) => !v)}
                className="w-full p-4 sm:p-5 flex items-center justify-between gap-2 text-right cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                  <Search className="w-4 h-4 text-accent" />
                  <span>4 · إعدادات SEO (اختياري)</span>
                </span>
                {seoOpen ? (
                  <ChevronUp className="w-4 h-4 text-ink-muted shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-ink-muted shrink-0" />
                )}
              </button>

              {seoOpen && (
                <div className="px-5 pb-5 pt-3 border-t border-[var(--border-hairline)] space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs text-ink-muted">عنوان SEO</label>
                    <input
                      type="text"
                      value={seoTitle}
                      onChange={(e) => setSeoTitle(e.target.value)}
                      placeholder="عنوان محركات البحث..."
                      className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-ink-muted">وصف ميتا (Meta Description)</label>
                    <textarea
                      rows={3}
                      value={seoDescription}
                      onChange={(e) => setSeoDescription(e.target.value)}
                      placeholder="وصف مختصر يظهر في نتائج البحث..."
                      className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none leading-relaxed"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-ink-muted">الرابط المختصر (Slug)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={slugInput}
                      onChange={(e) => setSlugInput(e.target.value)}
                      placeholder="my-article-slug"
                      className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none"
                    />
                    <p className="text-[11px] text-ink-muted">
                      يُستخدم بأحرف لاتينية وشرطات فقط عند الحفظ.
                    </p>
                  </div>

                  {/* Honest note for fields without existing Supabase DB columns */}
                  <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
                    <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                      الحقول التالية تُحفظ ضمن المسودة المحلية فقط حالياً لعدم وجود أعمدة مقابلة لها في جدول <span dir="ltr">articles</span> (دون تعديل قاعدة البيانات):
                    </p>
                    <input
                      type="text"
                      value={focusKeywordLocal}
                      onChange={(e) => setFocusKeywordLocal(e.target.value)}
                      placeholder="الكلمة المفتاحية الرئيسية (Focus Keyword)"
                      className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                    />
                    <input
                      type="text"
                      value={keywordsLocal}
                      onChange={(e) => setKeywordsLocal(e.target.value)}
                      placeholder="كلمات مفتاحية مساندة (مفصولة بفاصلة)"
                      className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                    />
                    <input
                      type="text"
                      value={coverAltLocal}
                      onChange={(e) => setCoverAltLocal(e.target.value)}
                      placeholder="النص البديل لصورة الغلاف (Image ALT)"
                      className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                    />
                    <p className="text-[10px] text-ink-muted">
                      ملاحظة: النص البديل (ALT) للصور الداخلية داخل جسم المقال يُحفظ فعلياً في قاعدة البيانات.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Editorial Reviews */}
            {savedRecordId && (canPublish || reviews.length > 0) && (
              <div className="ios-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-ink">المراجعة التحريرية والملاحظات</h3>
                {canPublish && (
                  <div className="space-y-2 pb-3 hairline-b">
                    <select
                      value={reviewDecision}
                      onChange={(e) => setReviewDecision(e.target.value as EditorialDecision)}
                      className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                    >
                      <option value="approved">اعتماد تحريري</option>
                      <option value="changes_requested">طلب تعديلات (يعود لمسودة عند الحفظ)</option>
                      <option value="rejected">رفض / أرشفة</option>
                    </select>
                    <textarea
                      rows={3}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="ملاحظة تحريرية للكاتب أو لهيئة التحرير..."
                      className="w-full p-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                    />
                    <button
                      type="button"
                      disabled={submittingReview}
                      onClick={handleAddEditorialReview}
                      className="ios-tap w-full min-h-[36px] rounded-full bg-accent-soft text-accent text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {submittingReview ? 'جارٍ التسجيل...' : 'حفظ قرار المراجعة'}
                    </button>
                  </div>
                )}
                {reviews.length === 0 ? (
                  <p className="text-xs text-ink-muted">لا توجد ملاحظات مراجعة مسجّلة لهذه المادة بعد.</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {reviews.map((r) => (
                      <div key={r.id} className="p-2.5 rounded-xl bg-canvas hairline space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-accent">{editorialDecisionLabel(r.decision)}</span>
                          <span className="text-ink-muted">{formatArabicDate(r.created_at)}</span>
                        </div>
                        {r.note && (
                          <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line">
                            {r.note}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Mobile Sticky Bottom Action Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 p-3 bg-[var(--admin-glass-strong-bg)] backdrop-blur-xl border-t border-[var(--admin-glass-border-strong)] pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2 max-w-xl mx-auto">
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="ios-tap min-h-[42px] px-3.5 rounded-xl bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            {preview ? <PenLine className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>{preview ? 'تحرير' : 'معاينة'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSave('draft')}
            disabled={saving || uploadingCover || anyInlineUploading}
            className="ios-tap flex-1 min-h-[42px] px-3 rounded-xl bg-surface-subtle text-xs font-semibold text-ink cursor-pointer disabled:opacity-50 truncate"
          >
            حفظ مسودة
          </button>
          <button
            type="button"
            onClick={requestPublishOrSave}
            disabled={saving || uploadingCover || anyInlineUploading}
            className="ios-tap flex-1 min-h-[42px] px-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50 truncate"
          >
            {primaryBtnLabel}
          </button>
        </div>
      </div>

      {/* In-Page Link Insertion Modal */}
      {linkModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={confirmInsertLink}
            className="ios-card-lg max-w-md w-full p-6 space-y-4 animate-soft-enter"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">إدراج رابط داخل النص</h3>
              <button
                type="button"
                onClick={() => setLinkModal(null)}
                className="p-1.5 rounded-full text-ink-muted hover:text-ink cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs text-ink-muted">النص الظاهر للرابط</label>
                <input
                  type="text"
                  value={linkModal.label}
                  onChange={(e) => setLinkModal({ ...linkModal, label: e.target.value, error: '' })}
                  placeholder="مثال: اقرأ المزيد"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-ink-muted">الرابط (خارجي أو داخلي)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={linkModal.url}
                  onChange={(e) => setLinkModal({ ...linkModal, url: e.target.value, error: '' })}
                  placeholder="https://... أو /article/slug"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
                />
              </div>
              {linkModal.error && (
                <p className="text-xs text-red-700 dark:text-red-400">{linkModal.error}</p>
              )}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="ios-tap flex-1 min-h-[42px] rounded-full bg-accent text-white text-sm font-semibold cursor-pointer"
              >
                إدراج الرابط
              </button>
              <button
                type="button"
                onClick={() => setLinkModal(null)}
                className="flex-1 min-h-[42px] rounded-full bg-surface-subtle text-sm text-ink-secondary cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* In-Page Publish Confirmation Modal */}
      {publishConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="ios-card-lg max-w-md w-full p-6 space-y-5 animate-soft-enter">
            <div className="space-y-1.5 text-center">
              <h3 className="text-lg font-bold text-ink">تأكيد نشر المقال</h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                راجع الملخص قبل النشر المباشر على مجلة المساحة.
              </p>
            </div>
            <div className="rounded-xl bg-canvas hairline p-4 space-y-2 text-xs text-ink-secondary">
              <p className="font-bold text-ink truncate">{title}</p>
              <p>القسم: {selectedCategoryName}</p>
              <p>عدد الكلمات: {formatNumber(articleStats.wordCount)}</p>
              <p>صورة الغلاف: {effectiveCoverUrl ? 'موجودة' : 'بدون غلاف'}</p>
              <p>الصور الداخلية: {articleStats.inlineImagesCount}</p>
              <p>المصادر والمراجع: {articleStats.sourcesCount}</p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleSave('published')}
                disabled={saving}
                className="ios-tap flex-1 min-h-[44px] rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'جارٍ النشر...' : 'تأكيد النشر الآن'}
              </button>
              <button
                type="button"
                onClick={() => setPublishConfirmOpen(false)}
                className="flex-1 min-h-[44px] rounded-full bg-surface-subtle text-sm text-ink-secondary cursor-pointer"
              >
                مراجعة إضافية
              </button>
            </div>
          </div>
        </div>
      )}

      {cropFile && (
        <ImageCropModal
          file={cropFile}
          defaultPresetId="16:10"
          title="تجهيز وقص غلاف المقال"
          onCancel={() => setCropFile(null)}
          onConfirm={(result) => void handleCropConfirm(result)}
        />
      )}
    </div>
  );
}
