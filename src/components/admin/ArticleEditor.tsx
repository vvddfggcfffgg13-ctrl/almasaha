import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  Image as ImageIcon,
  LayoutTemplate,
  Link2,
  Monitor,
  Palette,
  PenLine,
  Plus,
  RotateCcw,
  Smartphone,
  Trash2,
  Upload,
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
import { editorialDecisionLabel, formatArabicDate, isEditorOrHigher } from '../../lib/utils';
import { EDITORIAL_CATEGORIES } from '../../lib/editorialCategories';
import { ArticleBlockRenderer } from '../articles/ArticleBlockRenderer';
import { PoemEditor } from './PoemEditor';
import { DraftStatusBar, type DraftSaveState } from '../ui/DraftStatusBar';
import { ImageCropModal } from './ImageCropModal';
import { NonDestructiveImageEditor } from './NonDestructiveImageEditor';
import { ArticleLinkModal } from './ArticleLinkModal';
import { ArticleSourcesEditor } from './ArticleSourcesEditor';
import { EditorialTemplateStudio } from './EditorialTemplateStudio';
import { EditorialTemplatePreview } from './EditorialTemplatePreview';
import {
  clearArticleTemplateSnapshot,
  getArticleTemplateSnapshot,
  saveArticleTemplateSnapshot,
} from '../../services/editorialTemplateService';
import type { EditorialTemplateConfig } from '../../lib/editorialTemplates';
import { kindLabel } from '../../lib/utils';

const GlobalImageEnginePanel = React.lazy(() =>
  import('./GlobalImageEnginePanel').then((m) => ({ default: m.GlobalImageEnginePanel }))
);
import {
  extractInlineLinks,
  getArticleLinkValidationError,
  insertLinkAtSelection,
  mergeSourcesBlock,
  removeLinkKeepText,
  replaceLinkInText,
  splitSourcesBlock,
  type ExtractedInlineLink,
} from '../../lib/articleLinks';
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
  ArticleSourceItem,
  ArticleStatus,
  Author,
  BlockType,
  Category,
  ContentKind,
  EditorialDecision,
  EditorialReview,
} from '../../types/database';

interface ArticleDraftData {
  title: string;
  subtitle: string;
  excerpt: string;
  coverUrl: string;
  coverCaption: string;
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
  blocks: ArticleBlock[];
  sources?: ArticleSourceItem[];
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

interface ArticleEditorProps {
  initial?: Article | null;
  categories: Category[];
  authors: Author[];
  onClose: () => void;
  onSaved: (saved: Article) => void;
}

export function ArticleEditor({
  initial,
  categories,
  authors,
  onClose,
  onSaved,
}: ArticleEditorProps) {
  const { user, role } = useAuth();
  const { toast } = useToast();
  const canPublish = isEditorOrHigher(role);

  const [preview, setPreview] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [templateStudioOpen, setTemplateStudioOpen] = useState(false);
  const [templateSnapshot, setTemplateSnapshot] = useState<EditorialTemplateConfig | null>(() =>
    initial?.id || initial?.slug ? getArticleTemplateSnapshot(initial.id, initial.slug) : null
  );
  const [saving, setSaving] = useState(false);
  const [savingAction, setSavingAction] = useState<ArticleStatus | null>(null);
  const savingRef = useRef(false);
  const [loadingBlocks, setLoadingBlocks] = useState(Boolean(initial?.id));
  const [uploadingCover, setUploadingCover] = useState(false);
  const [globalMediaOpen, setGlobalMediaOpen] = useState(false);
  const [designEditorOpen, setDesignEditorOpen] = useState(false);
  const [originalCoverUrl, setOriginalCoverUrl] = useState(initial?.cover_image_url ?? '');
  const isFounder = role === 'founder';

  const [title, setTitle] = useState(initial?.title ?? '');
  const [subtitle, setSubtitle] = useState(initial?.subtitle ?? '');
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? '');
  const [coverUrl, setCoverUrl] = useState(initial?.cover_image_url ?? '');
  const [coverCaption, setCoverCaption] = useState(initial?.cover_caption ?? '');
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
  const [isVisibleTouched, setIsVisibleTouched] = useState(false);
  const [seoTitle, setSeoTitle] = useState(initial?.seo_title ?? '');
  const [seoDescription, setSeoDescription] = useState(initial?.seo_description ?? '');
  const [blocks, setBlocks] = useState<ArticleBlock[]>([
    { id: 'init-1', block_order: 0, block_type: 'paragraph', content: { text: initial?.body_text ?? '' } },
  ]);
  const [sources, setSources] = useState<ArticleSourceItem[]>([]);
  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const [linkModal, setLinkModal] = useState<{
    open: boolean;
    mode: 'add' | 'edit';
    blockIdx: number;
    selectionStart: number;
    selectionEnd: number;
    initialLabel: string;
    initialUrl: string;
    initialOpenInNewTab: boolean;
  }>({
    open: false,
    mode: 'add',
    blockIdx: -1,
    selectionStart: 0,
    selectionEnd: 0,
    initialLabel: '',
    initialUrl: '',
    initialOpenInNewTab: true,
  });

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

  const draftKey = useMemo(
    () => buildDraftKey('article', user?.id, initial?.id ?? 'new'),
    [user?.id, initial?.id]
  );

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

  useEffect(() => {
    if (!initial?.id || initial.kind === 'poem') {
      setLoadingBlocks(false);
      return;
    }
    fetchArticleBlocks(initial.id)
      .then((loaded) => {
        if (restoredDraftAppliedRef.current) return;
        if (loaded.length > 0) {
          const split = splitSourcesBlock(loaded);
          setBlocks(
            split.contentBlocks.length > 0
              ? split.contentBlocks
              : [{ id: 'init-empty', block_order: 0, block_type: 'paragraph', content: { text: '' } }]
          );
          setSources(split.sources);
        } else if (initial.body_text) {
          setBlocks([
            { id: 'body-fallback', block_order: 0, block_type: 'paragraph', content: { text: initial.body_text } },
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

  // Restore saved article draft from IndexedDB on mount / record switch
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
            Boolean(d.sources && d.sources.length > 0) ||
            hasBlocksText;

          if (hasMeaningfulContent) {
            restoredDraftAppliedRef.current = true;
            skipNextAutosaveRef.current = true;
            setTitle(d.title ?? '');
            setSubtitle(d.subtitle ?? '');
            setExcerpt(d.excerpt ?? '');
            setCoverUrl(d.coverUrl ?? '');
            setCoverCaption(d.coverCaption ?? '');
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
            if (Array.isArray(d.blocks) && d.blocks.length > 0) {
              const split = splitSourcesBlock(d.blocks);
              setBlocks(
                split.contentBlocks.length > 0
                  ? split.contentBlocks
                  : [{ id: 'init-1', block_order: 0, block_type: 'paragraph', content: { text: '' } }]
              );
              setSources(Array.isArray(d.sources) ? d.sources : split.sources);
            } else if (Array.isArray(d.sources)) {
              setSources(d.sources);
            }
            if (stored.coverImage?.blob) {
              setPendingCoverBlob(stored.coverImage);
            }
            setDraftLastSavedAt(stored.savedAt);
            setDraftRestoredAt(stored.savedAt);
            setDraftSaveState('saved');
            setHasLocalDraft(true);
            toast('تمت استعادة مسودة المقال السابقة مع جميع حقولها.', 'info');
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
      title,
      subtitle,
      excerpt,
      coverUrl,
      coverCaption,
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
      blocks,
      sources,
    }),
    [
      title,
      subtitle,
      excerpt,
      coverUrl,
      coverCaption,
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
      blocks,
      sources,
    ]
  );

  const hasUnsavedContent = useMemo(() => {
    if (pendingCoverBlob?.blob) return true;
    const hasSourcesContent = sources.some(
      (s) => Boolean(s.source_name?.trim() || s.title?.trim() || s.url?.trim())
    );
    const hasBlockText = blocks.some((b) =>
      b.block_type === 'list'
        ? (b.content.items ?? []).some((x) => x.trim().length > 0)
        : Boolean(b.content.text?.trim() || b.content.url?.trim() || b.content.title?.trim())
    );
    if (!initial?.id) {
      return Boolean(
        title.trim() ||
          subtitle.trim() ||
          excerpt.trim() ||
          coverUrl.trim() ||
          coverCaption.trim() ||
          seoTitle.trim() ||
          seoDescription.trim() ||
          hasSourcesContent ||
          hasBlockText
      );
    }
    return (
      title !== (initial.title ?? '') ||
      subtitle !== (initial.subtitle ?? '') ||
      excerpt !== (initial.excerpt ?? '') ||
      coverUrl !== (initial.cover_image_url ?? '') ||
      coverCaption !== (initial.cover_caption ?? '') ||
      categoryId !== (initial.category_id ?? '') ||
      authorId !== (initial.author_id ?? '') ||
      seoTitle !== (initial.seo_title ?? '') ||
      seoDescription !== (initial.seo_description ?? '') ||
      hasSourcesContent ||
      hasBlockText
    );
  }, [pendingCoverBlob, initial, title, subtitle, excerpt, coverUrl, coverCaption, categoryId, authorId, seoTitle, seoDescription, blocks, sources]);

  const latestDraftRef = useRef({
    data: currentDraftData,
    coverBlob: pendingCoverBlob,
    hasContent: hasUnsavedContent,
    key: draftKey,
    ownerId: user?.id ?? 'guest',
    recordId: initial?.id ?? 'new',
    baseUpdatedAt: initial?.updated_at ?? null,
  });

  useEffect(() => {
    latestDraftRef.current = {
      data: currentDraftData,
      coverBlob: pendingCoverBlob,
      hasContent: hasUnsavedContent,
      key: draftKey,
      ownerId: user?.id ?? 'guest',
      recordId: initial?.id ?? 'new',
      baseUpdatedAt: initial?.updated_at ?? null,
    };
  }, [currentDraftData, pendingCoverBlob, hasUnsavedContent, draftKey, user?.id, initial?.id, initial?.updated_at]);

  const persistDraftNow = async (silent = false) => {
    const snap = latestDraftRef.current;
    if (!snap.hasContent || draftDeletedRef.current || initial?.kind === 'poem') return;
    if (!silent) setDraftSaveState('saving');
    const savedAt = Date.now();
    const ok = await saveDraft<ArticleDraftData>({
      key: snap.key,
      scope: 'article',
      ownerId: snap.ownerId,
      recordId: snap.recordId,
      savedAt,
      baseUpdatedAt: snap.baseUpdatedAt,
      data: snap.data,
      coverImage: snap.coverBlob,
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
    setTitle(initial?.title ?? '');
    setSubtitle(initial?.subtitle ?? '');
    setExcerpt(initial?.excerpt ?? '');
    setCoverUrl(initial?.cover_image_url ?? '');
    setCoverCaption(initial?.cover_caption ?? '');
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
    setBlocks([
      { id: 'init-1', block_order: 0, block_type: 'paragraph', content: { text: initial?.body_text ?? '' } },
    ]);
    setSources([]);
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
    if (!initial?.id || !user || !canPublish || submittingReview) return;
    setSubmittingReview(true);
    try {
      const created = await createEditorialReview(initial.id, user.id, reviewDecision, reviewNote);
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

  const getBlockRawText = (block: ArticleBlock): string =>
    block.block_type === 'list' ? (block.content.items ?? []).join('\n') : block.content.text ?? '';

  const setBlockRawText = (idx: number, blockType: BlockType, nextText: string) => {
    if (blockType === 'list') {
      updateBlock(idx, { items: nextText.split('\n') });
    } else {
      updateBlock(idx, { text: nextText });
    }
  };

  const openAddLinkModal = (idx: number) => {
    const block = blocks[idx];
    if (!block) return;
    const key = block.id || String(idx);
    const el = textareaRefs.current[key];
    const rawText = getBlockRawText(block);
    const start = el ? el.selectionStart ?? rawText.length : rawText.length;
    const end = el ? el.selectionEnd ?? start : start;
    const selected = rawText.slice(start, end).replace(/\r?\n/g, ' ').trim();
    setLinkModal({
      open: true,
      mode: 'add',
      blockIdx: idx,
      selectionStart: start,
      selectionEnd: end,
      initialLabel: selected,
      initialUrl: '',
      initialOpenInNewTab: true,
    });
  };

  const openEditLinkModal = (idx: number, link: ExtractedInlineLink) => {
    setLinkModal({
      open: true,
      mode: 'edit',
      blockIdx: idx,
      selectionStart: link.start,
      selectionEnd: link.end,
      initialLabel: link.label,
      initialUrl: link.url,
      initialOpenInNewTab: link.openInNewTab,
    });
  };

  const handleConfirmLink = (payload: { label: string; url: string; openInNewTab: boolean }) => {
    const idx = linkModal.blockIdx;
    const block = blocks[idx];
    if (!block) return;
    const rawText = getBlockRawText(block);
    const nextText =
      linkModal.mode === 'edit'
        ? replaceLinkInText(
            rawText,
            linkModal.selectionStart,
            linkModal.selectionEnd,
            payload.label,
            payload.url,
            payload.openInNewTab
          )
        : insertLinkAtSelection(
            rawText,
            linkModal.selectionStart,
            linkModal.selectionEnd,
            payload.label,
            payload.url,
            payload.openInNewTab
          );
    setBlockRawText(idx, block.block_type, nextText);
    setLinkModal((prev) => ({ ...prev, open: false }));
    toast(linkModal.mode === 'edit' ? 'تم تحديث الرابط داخل النص.' : 'تمت إضافة الرابط داخل النص.', 'success');
  };

  const handleRemoveLinkKeepText = () => {
    const idx = linkModal.blockIdx;
    const block = blocks[idx];
    if (!block) return;
    const rawText = getBlockRawText(block);
    const nextText = removeLinkKeepText(
      rawText,
      linkModal.selectionStart,
      linkModal.selectionEnd,
      linkModal.initialLabel
    );
    setBlockRawText(idx, block.block_type, nextText);
    setLinkModal((prev) => ({ ...prev, open: false }));
    toast('تم حذف الرابط مع الاحتفاظ بالنص.', 'info');
  };

  const handleQuickRemoveLink = (idx: number, link: ExtractedInlineLink) => {
    const block = blocks[idx];
    if (!block) return;
    const rawText = getBlockRawText(block);
    const nextText = removeLinkKeepText(rawText, link.start, link.end, link.label);
    setBlockRawText(idx, block.block_type, nextText);
    toast('تم حذف الرابط مع الاحتفاظ بالنص.', 'info');
  };

  const uploadProcessedCover = async (blobData: StoredCoverBlob): Promise<string | null> => {
    if (!user) return null;
    setUploadingCover(true);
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
      await saveDraft<ArticleDraftData>({
        key: draftKey,
        scope: 'article',
        ownerId: user.id,
        recordId: initial?.id ?? 'new',
        savedAt: Date.now(),
        baseUpdatedAt: initial?.updated_at ?? null,
        data: { ...latestDraftRef.current.data, coverUrl: asset.public_url },
        coverImage: null,
      });
      toast('تم رفع صورة الغلاف بنجاح.', 'success');
      return asset.public_url;
    } catch (err) {
      toast(
        formatSupabaseError(
          err,
          'تعذّر رفع الغلاف الآن، لكنه محفوظ محلياً ضمن المسودة ويمكنك إعادة المحاولة.'
        ),
        'error'
      );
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
    await saveDraft<ArticleDraftData>({
      key: draftKey,
      scope: 'article',
      ownerId: user?.id ?? 'guest',
      recordId: initial?.id ?? 'new',
      savedAt: Date.now(),
      baseUpdatedAt: initial?.updated_at ?? null,
      data: latestDraftRef.current.data,
      coverImage: blobEntry,
    });
    setHasLocalDraft(true);
    setDraftLastSavedAt(Date.now());
    setDraftSaveState('saved');

    await uploadProcessedCover(blobEntry);
  };

  const handleSaveDesignedCover = async (result: {
    dataUrl: string;
    width: number;
    height: number;
    label: string;
    approve: boolean;
  }) => {
    const res = await fetch(result.dataUrl);
    const blob = await res.blob();
    const safeName = `designed-${Date.now()}.jpg`;
    const blobEntry: StoredCoverBlob = {
      blob,
      fileName: safeName,
      mimeType: blob.type || 'image/jpeg',
    };
    if (!originalCoverUrl && coverUrl) {
      setOriginalCoverUrl(coverUrl);
    }
    if (!result.approve) {
      toast('تم تجهيز النسخة المصممة دون اعتمادها على المقال. اضغط «اعتماد وحفظ كنسخة» لاعتمادها.', 'info');
      return;
    }
    // Preserve original cover URL untouched; upload designed image as a brand-new independent file
    setPendingCoverBlob(blobEntry);
    setDesignEditorOpen(false);
    await saveDraft<ArticleDraftData>({
      key: draftKey,
      scope: 'article',
      ownerId: user?.id ?? 'guest',
      recordId: initial?.id ?? 'new',
      savedAt: Date.now(),
      baseUpdatedAt: initial?.updated_at ?? null,
      data: latestDraftRef.current.data,
      coverImage: blobEntry,
    });
    const uploadedUrl = await uploadProcessedCover(blobEntry);
    if (uploadedUrl) {
      toast('تم حفظ النسخة المصممة بشكل مستقل واعتمادها، مع بقاء الصورة الأصلية محفوظة.', 'success');
    }
  };

  const handleSave = async (targetStatus: ArticleStatus) => {
    if (savingRef.current) return;
    if (!user) {
      toast('انتهت جلسة تسجيل الدخول. يرجى تسجيل الدخول مجدداً.', 'error');
      return;
    }
    if (uploadingCover) {
      toast('انتظر حتى يكتمل رفع صورة الغلاف أولاً.', 'info');
      return;
    }
    if (title.trim().length < 3) {
      toast('يرجى إدخال عنوان المقال (3 أحرف على الأقل).', 'error');
      return;
    }

    const effectiveStatus: ArticleStatus =
      !canPublish && (targetStatus === 'published' || targetStatus === 'archived')
        ? 'in_review'
        : targetStatus;

    // Validate non-empty content before publishing
    if (effectiveStatus === 'published') {
      const hasBlocks = blocks.some((b) =>
        b.block_type === 'divider'
          ? false
          : b.block_type === 'list'
          ? (b.content.items ?? []).some((x) => x.trim().length > 0)
          : Boolean(b.content.text?.trim() || b.content.url?.trim())
      );
      if (!hasBlocks) {
        toast('لا يمكن نشر مقال بدون محتوى. أضف فقرة أو كتلة نصية أولاً.', 'error');
        return;
      }
    }

    // Validate all non-empty source URLs before saving/publishing
    for (let i = 0; i < sources.length; i += 1) {
      const src = sources[i];
      if (src.url?.trim()) {
        const srcErr = getArticleLinkValidationError(src.url);
        if (srcErr) {
          toast(`خطأ في رابط المرجع رقم ${i + 1}: ${srcErr}`, 'error');
          return;
        }
      }
    }

    // When publishing a hidden draft (e.g. from Smart Editor), make it visible unless explicitly unchecked
    const resolvedIsVisible = !canPublish
      ? false
      : effectiveStatus === 'published' && initial?.status !== 'published' && !isVisibleTouched
      ? true
      : isVisible;

    savingRef.current = true;
    setSaving(true);
    setSavingAction(effectiveStatus);
    try {
      let resolvedCoverUrl = coverUrl.trim() || null;
      if (pendingCoverBlob?.blob) {
        const uploadedUrl = await uploadProcessedCover(pendingCoverBlob);
        if (!uploadedUrl) {
          return;
        }
        resolvedCoverUrl = uploadedUrl;
      }

      const finalBlocks = mergeSourcesBlock(blocks, sources);

      const saved = await saveArticle({
        id: initial?.id,
        slug: initial?.slug,
        existingPublishedAt: initial?.published_at,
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
        is_visible: resolvedIsVisible,
        allow_comments: allowComments,
        scheduled_at: canPublish ? scheduledAt || null : null,
        seo_title: seoTitle,
        seo_description: seoDescription,
        blocks: finalBlocks,
        actorId: user.id,
      });

      if (!saved?.id || saved.status !== effectiveStatus) {
        throw new Error('لم يؤكّد الخادم حفظ المادة بالحالة المطلوبة.');
      }

      // Clean up local draft without blocking UI completion on IndexedDB
      if (effectiveStatus === 'published') {
        draftDeletedRef.current = true;
        setHasLocalDraft(false);
        setDraftRestoredAt(null);
        void deleteDraft(draftKey);
      } else {
        void persistDraftNow(true);
      }

      // Persist independent template snapshot keyed by saved article ID & slug
      if (templateSnapshot) {
        const snapRes = saveArticleTemplateSnapshot(
          { id: saved.id, slug: saved.slug },
          templateSnapshot
        );
        if (!snapRes.ok) {
          toast(
            snapRes.error || 'حُفظ المقال لكن تعذّر حفظ تصميم القالب محلياً في المتصفح.',
            'info'
          );
        }
      }

      setStatus(saved.status);
      setIsVisible(saved.is_visible);

      toast(
        effectiveStatus === 'published'
          ? 'تم نشر المقال بنجاح وحفظ جميع الحقول.'
          : effectiveStatus === 'in_review'
          ? 'أُرسل المقال للمراجعة التحريرية.'
          : 'تم حفظ المسودة بنجاح.',
        'success'
      );
      onSaved(saved);
    } catch (err) {
      void persistDraftNow(true);
      toast(formatSupabaseError(err, 'تعذّر حفظ المقال — تم الاحتفاظ بمسودتك المحلية بأمان.'), 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
      setSavingAction(null);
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

  return (
    <div className="space-y-6 animate-soft-enter">
      {/* Top Action Bar */}
      <div className="ios-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">
            {initial ? 'تعديل المقال' : 'مقال جديد'}
          </h2>
          <p className="text-xs text-ink-muted">
            يُحفظ المحتوى الكامل والكتل والوسائط وبيانات SEO في قاعدة البيانات.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTemplateStudioOpen(true)}
            className="ios-tap px-3.5 py-2 rounded-full bg-surface-subtle hairline text-xs font-medium text-ink hover:text-accent inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-accent" />
            <span>{templateSnapshot ? `القالب: ${templateSnapshot.name}` : 'القوالب والتصميم'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="ios-tap px-4 py-2 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            {preview ? <PenLine className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{preview ? 'المحرر' : 'معاينة القارئ'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSave('draft')}
            disabled={saving || uploadingCover}
            className="ios-tap px-4 py-2 rounded-full bg-surface-subtle text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
          >
            {savingAction === 'draft'
              ? 'جارٍ حفظ المسودة...'
              : initial?.status === 'published'
              ? 'إلغاء النشر (مسودة)'
              : 'حفظ مسودة'}
          </button>
          <button
            type="button"
            onClick={() =>
              void handleSave(
                canPublish
                  ? status === 'published' || status === 'archived' || status === 'in_review'
                    ? status
                    : 'published'
                  : 'in_review'
              )
            }
            disabled={saving || uploadingCover}
            className="ios-tap px-5 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving
              ? savingAction === 'published'
                ? 'جارٍ النشر...'
                : savingAction === 'in_review'
                ? 'جارٍ الإرسال...'
                : 'جارٍ الحفظ...'
              : canPublish
              ? status === 'archived'
                ? 'حفظ كمؤرشف'
                : status === 'in_review'
                ? 'حفظ قيد المراجعة'
                : initial?.status === 'published'
                ? 'حفظ التعديلات'
                : 'نشر المقال'
              : 'إرسال للمراجعة'}
          </button>
          <button type="button" onClick={onClose} className="px-3 py-2 text-xs text-ink-muted hover:text-ink cursor-pointer">
            إلغاء
          </button>
        </div>
      </div>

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
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 max-w-5xl mx-auto">
            <p className="text-xs text-ink-muted">
              {templateSnapshot
                ? `معاينة وفق النسخة المستقلة للقالب «${templateSnapshot.name}»`
                : 'معاينة القارئ بالنسق القياسي لمجلة المساحة'}
            </p>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface hairline text-xs">
              <button
                type="button"
                onClick={() => setPreviewViewport('desktop')}
                className={`px-3 py-1 rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                  previewViewport === 'desktop' ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>كمبيوتر</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('mobile')}
                className={`px-3 py-1 rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                  previewViewport === 'mobile' ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>هاتف</span>
              </button>
            </div>
          </div>
          {templateSnapshot ? (
            <div className="max-w-5xl mx-auto">
              <EditorialTemplatePreview
                template={templateSnapshot}
                mode={previewViewport}
                data={{
                  title: title || 'عنوان المقال',
                  subtitle,
                  excerpt,
                  categoryName: categories.find((c) => c.id === categoryId)?.name_ar,
                  kindLabel: kindLabel(kind),
                  authorName: authors.find((a) => a.id === authorId)?.display_name || 'هيئة التحرير',
                  dateIso: initial?.published_at || new Date().toISOString(),
                  readingTimeMinutes: Math.max(1, Math.ceil(blocks.map((b) => b.content.text || '').join(' ').split(/\s+/).filter(Boolean).length / 180)),
                  coverUrl: effectiveCoverUrl,
                  coverCaption,
                  blocks: mergeSourcesBlock(blocks, sources),
                }}
              />
            </div>
          ) : (
            <div
              className={`mx-auto ios-card-lg p-6 sm:p-10 space-y-6 ${
                previewViewport === 'mobile' ? 'max-w-[390px] shadow-lg' : 'max-w-3xl'
              }`}
            >
              <h1 className="text-3xl sm:text-4xl font-bold text-ink text-center leading-[1.28]">
                {title || 'عنوان المقال'}
              </h1>
              {subtitle && <p className="text-base text-ink-muted text-center leading-[1.8]">{subtitle}</p>}
              {effectiveCoverUrl && (
                <img
                  src={effectiveCoverUrl}
                  alt={title}
                  referrerPolicy="no-referrer"
                  className="w-full rounded-2xl aspect-[16/10] object-cover"
                />
              )}
              <ArticleBlockRenderer blocks={mergeSourcesBlock(blocks, sources)} />
            </div>
          )}
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <div className="ios-card p-5 space-y-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="العنوان الرئيسي..."
                className="w-full p-3.5 rounded-xl bg-canvas hairline text-xl sm:text-2xl font-bold text-ink outline-none focus:border-accent"
              />
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="العنوان الفرعي..."
                className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
              <textarea
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                rows={2}
                placeholder="ملخص المقال..."
                className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-3">
                {blocks.map((block, idx) => {
                  const blockKey = block.id || String(idx);
                  const supportsInlineLinks =
                    block.block_type === 'paragraph' ||
                    block.block_type === 'heading2' ||
                    block.block_type === 'heading3' ||
                    block.block_type === 'quote' ||
                    block.block_type === 'callout' ||
                    block.block_type === 'poem_stanza' ||
                    block.block_type === 'list';
                  const rawBlockText = supportsInlineLinks ? getBlockRawText(block) : '';
                  const detectedLinks = supportsInlineLinks ? extractInlineLinks(rawBlockText) : [];

                  return (
                  <div key={blockKey} className="ios-card p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                      <span className="font-semibold text-accent">
                        {BLOCK_TYPE_LABELS.find((l) => l.type === block.block_type)?.label}
                      </span>
                      <div className="flex items-center gap-1">
                        {supportsInlineLinks && (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => openAddLinkModal(idx)}
                            className="ios-tap px-2.5 py-1 rounded-full bg-accent-soft text-accent text-[11px] font-semibold inline-flex items-center gap-1 ml-1 cursor-pointer"
                            title="حدّد كلمة أو عبارة ثم اضغط لإضافة رابط"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>إضافة رابط</span>
                          </button>
                        )}
                        <button type="button" onClick={() => moveBlock(idx, -1)} className="p-1.5 hover:text-ink cursor-pointer" aria-label="لأعلى"><ArrowUp className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => moveBlock(idx, 1)} className="p-1.5 hover:text-ink cursor-pointer" aria-label="لأسفل"><ArrowDown className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => removeBlock(idx)} className="p-1.5 hover:text-red-600 cursor-pointer" aria-label="حذف"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>

                    {block.block_type === 'divider' ? (
                      <div className="h-px bg-line my-2" />
                    ) : block.block_type === 'image' || block.block_type === 'audio' || block.block_type === 'video' ? (
                      <div className="space-y-2">
                        <input
                          type="url"
                          dir="ltr"
                          value={block.content.url ?? ''}
                          onChange={(e) => updateBlock(idx, { url: e.target.value })}
                          placeholder="رابط الملف أو YouTube / Vimeo..."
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
                      <textarea
                        ref={(el) => {
                          textareaRefs.current[blockKey] = el;
                        }}
                        rows={4}
                        value={(block.content.items ?? []).join('\n')}
                        onChange={(e) => updateBlock(idx, { items: e.target.value.split('\n') })}
                        placeholder="عنصر في كل سطر..."
                        className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none"
                      />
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
                          rows={block.block_type === 'heading2' || block.block_type === 'heading3' ? 2 : 4}
                          value={block.content.text ?? ''}
                          onChange={(e) => updateBlock(idx, { text: e.target.value })}
                          placeholder="اكتب النص... (حدّد أي كلمة واضغط «إضافة رابط»)"
                          className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed outline-none"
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

                    {detectedLinks.length > 0 && (
                      <div className="pt-2 hairline-t space-y-1.5">
                        <p className="text-[11px] font-medium text-ink-muted">
                          الروابط داخل هذه الكتلة ({detectedLinks.length}):
                        </p>
                        <div className="space-y-1.5">
                          {detectedLinks.map((lnk, lIdx) => (
                            <div
                              key={`${lnk.start}-${lnk.end}-${lIdx}`}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-canvas hairline text-[11px]"
                            >
                              <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-semibold text-ink break-words">{lnk.label}</span>
                                <span dir="ltr" className="text-ink-muted truncate max-w-[220px]">
                                  {lnk.url}
                                </span>
                                {lnk.openInNewTab && (
                                  <span className="text-[10px] text-accent">تبويب جديد</span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditLinkModal(idx, lnk)}
                                  className="text-accent hover:underline font-medium cursor-pointer"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQuickRemoveLink(idx, lnk)}
                                  className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer"
                                >
                                  حذف الرابط
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })}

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

                <ArticleSourcesEditor sources={sources} onChange={setSources} />
            </div>
          </div>

          <aside className="lg:col-span-4 space-y-4">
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
                <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink">
                  <option value="">بدون قسم</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                </select>
                {categories.length === 0 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    لا توجد أقسام بعد. أغلق المحرر واضغط «تجهيز الأقسام التحريرية ({EDITORIAL_CATEGORIES.length})» في لوحة الإدارة.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <label className="text-xs text-ink-muted">الكاتب</label>
                <select value={authorId} onChange={(e) => setAuthorId(e.target.value)} className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink">
                  <option value="">{canPublish ? 'هيئة التحرير' : 'بدون ملف كاتب مرتبط'}</option>
                  {availableAuthors.map((a) => <option key={a.id} value={a.id}>{a.display_name}</option>)}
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
                    <select value={status} onChange={(e) => setStatus(e.target.value as ArticleStatus)} className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink">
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
                      <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} className="accent-[var(--brand-accent)]" />
                      <span>مقال افتتاحي مميز</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={isEditorsPick} onChange={(e) => setIsEditorsPick(e.target.checked)} className="accent-[var(--brand-accent)]" />
                      <span>ضمن المقالات المختارة</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isVisible}
                        onChange={(e) => {
                          setIsVisibleTouched(true);
                          setIsVisible(e.target.checked);
                        }}
                        className="accent-[var(--brand-accent)]"
                      />
                      <span>مرئي للقرّاء</span>
                    </label>
                  </>
                )}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={allowComments} onChange={(e) => setAllowComments(e.target.checked)} className="accent-[var(--brand-accent)]" />
                  <span>تفعيل التعليقات</span>
                </label>
              </div>
            </div>

            {initial?.id && (canPublish || reviews.length > 0) && (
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
                        {r.note && <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line">{r.note}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="ios-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-ink">صورة الغلاف</h3>
              {effectiveCoverUrl && (
                <div className="relative rounded-xl overflow-hidden bg-surface-subtle">
                  <img src={effectiveCoverUrl} alt="غلاف المقال" referrerPolicy="no-referrer" className="w-full aspect-[16/10] object-cover" />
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
                  <span>{uploadingCover ? 'جارٍ الرفع...' : effectiveCoverUrl ? 'استبدال الصورة' : 'رفع صورة من الجهاز'}</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={handleCoverUpload} disabled={uploadingCover} className="sr-only" />
                </label>
                {effectiveCoverUrl && (
                  <button
                    type="button"
                    onClick={() => setDesignEditorOpen(true)}
                    disabled={uploadingCover}
                    className="ios-tap min-h-[40px] px-3.5 rounded-full bg-surface-subtle hairline text-ink hover:text-accent text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>تحرير وتصميم الصورة</span>
                  </button>
                )}
                {originalCoverUrl && coverUrl && originalCoverUrl !== coverUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoverUrl(originalCoverUrl);
                      setPendingCoverBlob(null);
                      toast('تمت استعادة الصورة الأصلية.', 'info');
                    }}
                    disabled={uploadingCover}
                    className="ios-tap min-h-[40px] px-3 rounded-full bg-surface-subtle text-ink-secondary hover:text-ink text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>الأصل</span>
                  </button>
                )}
                {isFounder && (
                  <button
                    type="button"
                    onClick={() => setGlobalMediaOpen(true)}
                    className="ios-tap min-h-[40px] px-3.5 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>استوديو الصور</span>
                  </button>
                )}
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
              <p className="text-[11px] text-ink-muted leading-relaxed">
                يُتاح قص وتوسيط الصورة وتحسين حجمها تلقائياً عند الرفع دون الحاجة لتعديلها خارج الموقع.
              </p>
              <input
                type="text"
                value={coverCaption}
                onChange={(e) => setCoverCaption(e.target.value)}
                placeholder="وصف صورة الغلاف..."
                className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
              />
            </div>

            <div className="ios-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-ink">بيانات SEO</h3>
              <input
                type="text"
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder="عنوان محركات البحث..."
                className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
              />
              <textarea
                rows={2}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="وصف مختصر لمحركات البحث..."
                className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
              />
            </div>
          </aside>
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

      {designEditorOpen && effectiveCoverUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center p-3 sm:p-5 overflow-y-auto"
          dir="rtl"
        >
          <div className="w-full max-w-5xl my-auto">
            <NonDestructiveImageEditor
              imageUrl={effectiveCoverUrl}
              imageTitle={title || 'غلاف المقال'}
              defaultHeadline={title}
              defaultSubtitle={subtitle || excerpt.slice(0, 80)}
              onSaveVersion={handleSaveDesignedCover}
              onClose={() => setDesignEditorOpen(false)}
            />
          </div>
        </div>
      )}

      <ArticleLinkModal
        open={linkModal.open}
        mode={linkModal.mode}
        initialLabel={linkModal.initialLabel}
        initialUrl={linkModal.initialUrl}
        initialOpenInNewTab={linkModal.initialOpenInNewTab}
        onClose={() => setLinkModal((prev) => ({ ...prev, open: false }))}
        onConfirm={handleConfirmLink}
        onRemoveKeepText={linkModal.mode === 'edit' ? handleRemoveLinkKeepText : undefined}
      />

      {isFounder && globalMediaOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center p-3 sm:p-5 overflow-y-auto"
          dir="rtl"
        >
          <div className="w-full max-w-6xl bg-canvas rounded-3xl p-4 sm:p-5 my-4">
            <React.Suspense
              fallback={
                <div className="p-8 text-center text-sm text-ink-muted">جارٍ تحميل استوديو الصور...</div>
              }
            >
              <GlobalImageEnginePanel
                initialTitle={title}
                initialContent={excerpt}
                mode="cover"
                compact
                linkedContentId={initial?.id}
                linkedContentType="article"
                linkedContentTitle={title}
                onClose={() => setGlobalMediaOpen(false)}
                onSelectImage={(payload) => {
                  setCoverUrl(payload.url);
                  setPendingCoverBlob(null);
                  setCoverCaption(
                    `${payload.caption}${payload.attribution ? ` — ${payload.attribution}` : ''}`
                  );
                  setGlobalMediaOpen(false);
                }}
              />
            </React.Suspense>
          </div>
        </div>
      )}
      <EditorialTemplateStudio
        open={templateStudioOpen}
        onClose={() => setTemplateStudioOpen(false)}
        userId={user?.id}
        activeSnapshot={templateSnapshot}
        canInsertStarterBlocks
        previewData={{
          title: title || 'عنوان المقال',
          subtitle,
          excerpt,
          categoryName: categories.find((c) => c.id === categoryId)?.name_ar,
          kindLabel: kindLabel(kind),
          authorName: authors.find((a) => a.id === authorId)?.display_name || 'هيئة التحرير',
          dateIso: initial?.published_at || new Date().toISOString(),
          readingTimeMinutes: Math.max(1, Math.ceil(blocks.map((b) => b.content.text || '').join(' ').split(/\s+/).filter(Boolean).length / 180)),
          coverUrl: effectiveCoverUrl,
          coverCaption,
          blocks: mergeSourcesBlock(blocks, sources),
        }}
        onApplyTemplate={(snapshot, insertStarter) => {
          setTemplateSnapshot(snapshot);
          if (initial?.id || initial?.slug) {
            saveArticleTemplateSnapshot({ id: initial?.id, slug: initial?.slug }, snapshot);
          }
          if (insertStarter && snapshot.starterBlocks && snapshot.starterBlocks.length > 0) {
            const hasExistingText = blocks.some((b) =>
              b.block_type === 'list'
                ? (b.content.items ?? []).some((x) => x.trim().length > 0)
                : Boolean(b.content.text?.trim() || b.content.url?.trim())
            );
            const scaffold = snapshot.starterBlocks.map((sb, i) => ({
              id: `tpl-${Date.now()}-${i}`,
              block_order: hasExistingText ? blocks.length + i : i,
              block_type: sb.block_type,
              content: { ...sb.content },
            }));
            setBlocks((prev) => (hasExistingText ? [...prev, ...scaffold] : scaffold));
          }
        }}
        onResetSnapshot={() => {
          setTemplateSnapshot(null);
          if (initial?.id || initial?.slug) {
            clearArticleTemplateSnapshot({ id: initial?.id, slug: initial?.slug });
          }
        }}
        onToast={(msg, type) => toast(msg, type ?? 'info')}
      />
    </div>
  );
}
