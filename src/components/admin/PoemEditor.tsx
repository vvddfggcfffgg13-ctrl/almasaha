import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Feather,
  Image as ImageIcon,
  LayoutTemplate,
  Monitor,
  Palette,
  PenLine,
  RotateCcw,
  Search,
  Send,
  Smartphone,
  SplitSquareHorizontal,
  Trash2,
  Upload,
  UserRound,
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
import { editorialDecisionLabel, formatArabicDate, isEditorOrHigher } from '../../lib/utils';
import {
  ARABIC_METERS,
  CLASSICAL_POETRY_THEMES,
  CLASSICAL_POETRY_TYPES,
  formatPoemMetaSubtitle,
  HEMISTICH_SEPARATOR,
  inferPoetrySpecialty,
  IRAQI_EXTRA_LETTERS,
  IRAQI_POETRY_CATEGORY_SLUG,
  IRAQI_POETRY_THEMES,
  IRAQI_POETRY_TYPE_VALUES,
  IRAQI_POETRY_TYPES,
  isClassicalPoetryType,
  isIraqiPopularPoem,
  isVerticalHemistichType,
  normalizeClassicalPoetryForm,
  parsePoemMetaSubtitle,
  POEM_FORM_OPTIONS,
  POETRY_SPECIALTIES,
  shouldShowMeter,
  shouldShowRhyme,
  type PoetrySpecialty,
} from '../../lib/poetryConfig';
import { PoemView } from '../articles/PoemView';
import { PoemCover } from '../articles/PoemCover';
import { DraftStatusBar, type DraftSaveState } from '../ui/DraftStatusBar';
import { ImageCropModal } from './ImageCropModal';
import { NonDestructiveImageEditor } from './NonDestructiveImageEditor';
import { EditorialTemplateStudio } from './EditorialTemplateStudio';
import { EditorialTemplatePreview } from './EditorialTemplatePreview';
import { PoemImportModal } from './PoemImportModal';
import { fetchPublicPoets, fetchStaffPoets } from '../../services/poetsService';
import { fetchPublicFigures } from '../../services/encyclopediaService';
import { normalizeForSearchComparison, type PoetRecord } from '../../lib/poetsConfig';
import type { FigureRecord } from '../../lib/figuresConfig';
import {
  clearArticleTemplateSnapshot,
  getArticleTemplateSnapshot,
  saveArticleTemplateSnapshot,
} from '../../services/editorialTemplateService';
import type { EditorialTemplateConfig } from '../../lib/editorialTemplates';

const GlobalImageEnginePanel = React.lazy(() =>
  import('./GlobalImageEnginePanel').then((m) => ({ default: m.GlobalImageEnginePanel }))
);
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
  ArticleStatus,
  Author,
  Category,
  EditorialDecision,
  EditorialReview,
} from '../../types/database';

interface PoemDraftData {
  title: string;
  track: PoetryTrack;
  selectedForm: string;
  customForm: string;
  meter: string;
  rhyme: string;
  rawi: string;
  theme: string;
  extraNote: string;
  specialty: PoetrySpecialty;
  bodyText: string;
  excerpt: string;
  poetName: string;
  authorId: string;
  categoryId: string;
  status: ArticleStatus;
  coverUrl: string;
  coverCaption: string;
  scheduledAt: string;
  isFeatured: boolean;
  isEditorsPick: boolean;
  isVisible: boolean;
  allowComments: boolean;
  seoDescription: string;
  showExcerptOnCover: boolean;
}

type PoetryTrack = 'classical' | 'iraqi';

interface PoemEditorProps {
  initial?: Article | null;
  categories: Category[];
  authors: Author[];
  onClose: () => void;
  onSaved: (saved: Article) => void;
}

/**
 * Independent mobile-first RTL poetry editor.
 * Reuses `public.articles` (`kind = 'poem'`, `blocks = []`) and `public.editorial_reviews`
 * with zero database schema changes. Preserves Iraqi letters (گ، چ، ژ، پ) verbatim.
 */
export function PoemEditor({
  initial,
  categories,
  authors,
  onClose,
  onSaved,
}: PoemEditorProps) {
  const { user, role } = useAuth();
  const { toast } = useToast();
  const canPublish = isEditorOrHigher(role);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const initialParsedMeta = useMemo(
    () => parsePoemMetaSubtitle(initial?.subtitle),
    [initial?.subtitle]
  );

  const initialTrack: PoetryTrack = useMemo(() => {
    if (!initial) return 'classical';
    return isIraqiPopularPoem(initial) ? 'iraqi' : 'classical';
  }, [initial]);

  const initialFormSelection = useMemo(() => {
    const rawType = (initial?.poetry_type ?? '').trim();
    if (!rawType) {
      return { selected: initialTrack === 'iraqi' ? 'غير محدد' : 'غير محدد', custom: '' };
    }
    if (initialTrack === 'iraqi') {
      if (IRAQI_POETRY_TYPE_VALUES.has(rawType)) {
        return { selected: rawType, custom: '' };
      }
      return { selected: 'أخرى', custom: rawType };
    }
    if (isClassicalPoetryType(rawType)) {
      return { selected: normalizeClassicalPoetryForm(rawType), custom: '' };
    }
    return { selected: 'أخرى', custom: rawType };
  }, [initial?.poetry_type, initialTrack]);

  const availableAuthors = canPublish
    ? authors
    : authors.filter((a) => user?.id && a.user_id === user.id);

  const defaultCategoryId = useMemo(() => {
    if (initial?.category_id) return initial.category_id;
    const preferredSlug = initialTrack === 'iraqi' ? IRAQI_POETRY_CATEGORY_SLUG : 'poetry';
    const matched = categories.find((c) => c.slug.toLowerCase() === preferredSlug);
    return matched?.id ?? categories[0]?.id ?? '';
  }, [initial?.category_id, initialTrack, categories]);

  const [preview, setPreview] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [templateStudioOpen, setTemplateStudioOpen] = useState(false);
  const [templateSnapshot, setTemplateSnapshot] = useState<EditorialTemplateConfig | null>(() =>
    initial?.id || initial?.slug ? getArticleTemplateSnapshot(initial.id, initial.slug) : null
  );
  const [saving, setSaving] = useState(false);
  const [savingAction, setSavingAction] = useState<ArticleStatus | null>(null);
  const savingRef = useRef(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [globalMediaOpen, setGlobalMediaOpen] = useState(false);
  const isFounder = role === 'founder';
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [coverPreviewMode, setCoverPreviewMode] = useState<'hero' | 'card'>('hero');
  const [showExcerptOnCover, setShowExcerptOnCover] = useState(true);

  const [title, setTitle] = useState(initial?.title ?? '');
  const [track, setTrack] = useState<PoetryTrack>(initialTrack);
  const [selectedForm, setSelectedForm] = useState(initialFormSelection.selected);
  const [customForm, setCustomForm] = useState(initialFormSelection.custom);
  const [meter, setMeter] = useState(initialParsedMeta.meter ?? '');
  const [rhyme, setRhyme] = useState(initialParsedMeta.rhyme ?? '');
  const [rawi, setRawi] = useState(initialParsedMeta.rawi ?? '');
  const [theme, setTheme] = useState(initialParsedMeta.theme ?? '');
  const [extraNote, setExtraNote] = useState(initialParsedMeta.extraNote ?? '');
  const [specialty, setSpecialty] = useState<PoetrySpecialty>(
    initial
      ? inferPoetrySpecialty(initial)
      : initialTrack === 'iraqi'
      ? 'الشعر الشعبي العراقي'
      : 'الشعر الفصيح'
  );
  const [bodyText, setBodyText] = useState(initial?.body_text ?? '');
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? '');
  const [poetName, setPoetName] = useState(
    () => initialParsedMeta.poetName ?? initial?.author?.display_name ?? ''
  );
  const [poetId, setPoetId] = useState(initial?.poet_id ?? '');
  const [figureId, setFigureId] = useState(initial?.figure_id ?? '');
  const [ownerLinkType, setOwnerLinkType] = useState<'poet' | 'figure'>(() =>
    initial?.figure_id && !initial?.poet_id ? 'figure' : 'poet'
  );
  const [figureSearch, setFigureSearch] = useState('');
  const [sourceRef, setSourceRef] = useState(initial?.source_ref ?? '');
  const [rightsStatus, setRightsStatus] = useState(initial?.rights_status || 'user_supplied');
  const [rightsNote, setRightsNote] = useState(initial?.rights_note ?? '');
  const [internalSourceUrl, setInternalSourceUrl] = useState(initial?.internal_source_url ?? '');
  const [encyclopediaPoets, setEncyclopediaPoets] = useState<PoetRecord[]>([]);
  const [encyclopediaFigures, setEncyclopediaFigures] = useState<FigureRecord[]>([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [authorId, setAuthorId] = useState(initial?.author_id ?? '');
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [status, setStatus] = useState<ArticleStatus>(initial?.status ?? 'draft');
  const [coverUrl, setCoverUrl] = useState(initial?.cover_image_url ?? '');
  const [coverCaption, setCoverCaption] = useState(initial?.cover_caption ?? '');
  const [scheduledAt, setScheduledAt] = useState(
    initial?.scheduled_at ? initial.scheduled_at.slice(0, 16) : ''
  );
  const [isFeatured, setIsFeatured] = useState(initial?.is_featured ?? false);
  const [isEditorsPick, setIsEditorsPick] = useState(initial?.is_editors_pick ?? false);
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true);
  const [isVisibleTouched, setIsVisibleTouched] = useState(false);
  const [allowComments, setAllowComments] = useState(initial?.allow_comments ?? true);
  const [seoDescription, setSeoDescription] = useState(initial?.seo_description ?? '');

  useEffect(() => {
    let active = true;
    const loader = canPublish ? fetchStaffPoets() : fetchPublicPoets();
    loader
      .then((res) => {
        if (active && Array.isArray(res.poets)) setEncyclopediaPoets(res.poets);
      })
      .catch(() => {
        // Non-blocking when Migration 013 hasn't been applied yet
      });
    fetchPublicFigures({ limit: 200, sort: 'alpha' })
      .then((res) => {
        if (active && Array.isArray(res.figures)) setEncyclopediaFigures(res.figures);
      })
      .catch(() => {
        // Non-blocking when Migration 014 hasn't been applied yet
      });
    return () => {
      active = false;
    };
  }, [canPublish]);

  const selectedFigure = useMemo(
    () => (figureId ? encyclopediaFigures.find((f) => f.id === figureId) ?? null : null),
    [figureId, encyclopediaFigures]
  );

  const filteredFigures = useMemo(() => {
    const q = normalizeForSearchComparison(figureSearch);
    if (!q) return encyclopediaFigures.slice(0, 40);
    return encyclopediaFigures
      .filter((f) => {
        const hay = normalizeForSearchComparison(
          [f.full_name, f.english_name, f.primary_role, ...(f.aliases || [])].filter(Boolean).join(' ')
        );
        return hay.includes(q);
      })
      .slice(0, 40);
  }, [encyclopediaFigures, figureSearch]);

  const [reviews, setReviews] = useState<EditorialReview[]>([]);
  const [reviewDecision, setReviewDecision] = useState<EditorialDecision>('approved');
  const [reviewNote, setReviewNote] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Image cropping & local draft autosave state
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [designEditorOpen, setDesignEditorOpen] = useState(false);
  const [originalCoverUrl, setOriginalCoverUrl] = useState(initial?.cover_image_url ?? '');
  const [pendingCoverBlob, setPendingCoverBlob] = useState<StoredCoverBlob | null>(null);
  const [pendingCoverPreviewUrl, setPendingCoverPreviewUrl] = useState<string>('');
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [draftSaveState, setDraftSaveState] = useState<DraftSaveState>('idle');
  const [draftLastSavedAt, setDraftLastSavedAt] = useState<number | null>(null);
  const [draftRestoredAt, setDraftRestoredAt] = useState<number | null>(null);
  const [hasLocalDraft, setHasLocalDraft] = useState(false);
  const skipNextAutosaveRef = useRef(false);
  const draftDeletedRef = useRef(false);

  const draftKey = useMemo(
    () => buildDraftKey('poem', user?.id, initial?.id ?? 'new'),
    [user?.id, initial?.id]
  );

  // Maintain live object URL for any un-uploaded cover Blob restored from IndexedDB or cropped locally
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

  const isIraqi = track === 'iraqi';
  const effectivePoetryType =
    selectedForm === 'أخرى' ? customForm.trim() || 'أخرى' : selectedForm;
  const showMeterField = !isIraqi && shouldShowMeter(effectivePoetryType);
  const showRhymeFields = shouldShowRhyme(effectivePoetryType);
  const isVerticalForm = isVerticalHemistichType(effectivePoetryType);
  const formOptions = useMemo(() => {
    const base = [...POEM_FORM_OPTIONS];
    const extras = isIraqi ? IRAQI_POETRY_TYPES : CLASSICAL_POETRY_TYPES;
    for (const item of extras) {
      if (!base.some((b) => b.value === item.value)) {
        base.push(item);
      }
    }
    if (!base.some((b) => b.value === 'أخرى')) {
      base.push({ value: 'أخرى', label: 'شكل شعري آخر', description: '' });
    }
    return base;
  }, [isIraqi]);
  const themeOptions = isIraqi ? IRAQI_POETRY_THEMES : CLASSICAL_POETRY_THEMES;

  useEffect(() => {
    if (!initial?.id) return;
    fetchEditorialReviews(initial.id)
      .then(setReviews)
      .catch(() => {
        // Role may not have reviews yet
      });
  }, [initial?.id]);

  // Restore saved poem draft from IndexedDB on mount / record switch
  useEffect(() => {
    let active = true;
    draftDeletedRef.current = false;
    setDraftHydrated(false);
    setDraftRestoredAt(null);
    setHasLocalDraft(false);

    loadDraft<PoemDraftData>(draftKey)
      .then((stored) => {
        if (!active) return;
        const isNew = !initial?.id;
        if (stored && shouldRestoreDraft(stored.savedAt, isNew, initial?.updated_at)) {
          const d = stored.data;
          const hasMeaningfulContent =
            Boolean(d.title?.trim()) ||
            Boolean(d.bodyText?.trim()) ||
            Boolean(d.excerpt?.trim()) ||
            Boolean(d.poetName?.trim()) ||
            Boolean(d.coverUrl?.trim()) ||
            Boolean(stored.coverImage?.blob);

          if (hasMeaningfulContent) {
            skipNextAutosaveRef.current = true;
            setTitle(d.title ?? '');
            setTrack(d.track ?? initialTrack);
            setSelectedForm(d.selectedForm ?? initialFormSelection.selected);
            setCustomForm(d.customForm ?? '');
            setMeter(d.meter ?? '');
            setRhyme(d.rhyme ?? '');
            setRawi(d.rawi ?? '');
            setTheme(d.theme ?? '');
            setExtraNote(d.extraNote ?? '');
            if (d.specialty) setSpecialty(d.specialty);
            setBodyText(d.bodyText ?? '');
            setExcerpt(d.excerpt ?? '');
            setPoetName(d.poetName ?? '');
            setAuthorId(d.authorId ?? '');
            if (d.categoryId) setCategoryId(d.categoryId);
            if (d.status) setStatus(d.status);
            setCoverUrl(d.coverUrl ?? '');
            setCoverCaption(d.coverCaption ?? '');
            setScheduledAt(d.scheduledAt ?? '');
            if (typeof d.isFeatured === 'boolean') setIsFeatured(d.isFeatured);
            if (typeof d.isEditorsPick === 'boolean') setIsEditorsPick(d.isEditorsPick);
            if (typeof d.isVisible === 'boolean') setIsVisible(d.isVisible);
            if (typeof d.allowComments === 'boolean') setAllowComments(d.allowComments);
            setSeoDescription(d.seoDescription ?? '');
            if (typeof d.showExcerptOnCover === 'boolean') {
              setShowExcerptOnCover(d.showExcerptOnCover);
            }
            if (stored.coverImage?.blob) {
              setPendingCoverBlob(stored.coverImage);
            }
            setDraftLastSavedAt(stored.savedAt);
            setDraftRestoredAt(stored.savedAt);
            setDraftSaveState('saved');
            setHasLocalDraft(true);
            toast('تمت استعادة مسودة القصيدة السابقة مع جميع حقولها.', 'info');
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

  const currentDraftData = useMemo<PoemDraftData>(
    () => ({
      title,
      track,
      selectedForm,
      customForm,
      meter,
      rhyme,
      rawi,
      theme,
      extraNote,
      specialty,
      bodyText,
      excerpt,
      poetName,
      authorId,
      categoryId,
      status,
      coverUrl,
      coverCaption,
      scheduledAt,
      isFeatured,
      isEditorsPick,
      isVisible,
      allowComments,
      seoDescription,
      showExcerptOnCover,
    }),
    [
      title,
      track,
      selectedForm,
      customForm,
      meter,
      rhyme,
      rawi,
      theme,
      extraNote,
      specialty,
      bodyText,
      excerpt,
      poetName,
      authorId,
      categoryId,
      status,
      coverUrl,
      coverCaption,
      scheduledAt,
      isFeatured,
      isEditorsPick,
      isVisible,
      allowComments,
      seoDescription,
      showExcerptOnCover,
    ]
  );

  const hasUnsavedContent = useMemo(() => {
    if (pendingCoverBlob?.blob) return true;
    if (!initial?.id) {
      return Boolean(
        title.trim() ||
          bodyText.trim() ||
          excerpt.trim() ||
          poetName.trim() ||
          coverUrl.trim() ||
          coverCaption.trim() ||
          meter.trim() ||
          rhyme.trim() ||
          rawi.trim() ||
          theme.trim() ||
          extraNote.trim() ||
          seoDescription.trim()
      );
    }
    return (
      title !== (initial.title ?? '') ||
      bodyText !== (initial.body_text ?? '') ||
      excerpt !== (initial.excerpt ?? '') ||
      coverUrl !== (initial.cover_image_url ?? '') ||
      coverCaption !== (initial.cover_caption ?? '') ||
      authorId !== (initial.author_id ?? '') ||
      categoryId !== (initial.category_id ?? '') ||
      effectivePoetryType !== (initial.poetry_type ?? '') ||
      poetName !== (initialParsedMeta.poetName ?? initial.author?.display_name ?? '') ||
      meter !== (initialParsedMeta.meter ?? '') ||
      rhyme !== (initialParsedMeta.rhyme ?? '') ||
      rawi !== (initialParsedMeta.rawi ?? '') ||
      theme !== (initialParsedMeta.theme ?? '') ||
      extraNote !== (initialParsedMeta.extraNote ?? '') ||
      seoDescription !== (initial.seo_description ?? '')
    );
  }, [
    pendingCoverBlob,
    initial,
    initialParsedMeta,
    title,
    bodyText,
    excerpt,
    poetName,
    coverUrl,
    coverCaption,
    authorId,
    categoryId,
    effectivePoetryType,
    meter,
    rhyme,
    rawi,
    theme,
    extraNote,
    seoDescription,
  ]);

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
    if (!snap.hasContent || draftDeletedRef.current) return;
    if (!silent) setDraftSaveState('saving');
    const savedAt = Date.now();
    const ok = await saveDraft<PoemDraftData>({
      key: snap.key,
      scope: 'poem',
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

  // Debounced autosave to IndexedDB while typing or editing cover
  useEffect(() => {
    if (!draftHydrated || draftDeletedRef.current) return;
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

  // Best-effort flush when tab is hidden or browser closes
  useEffect(() => {
    if (!draftHydrated) return;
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
    await deleteDraft(draftKey);
    skipNextAutosaveRef.current = true;
    setTitle(initial?.title ?? '');
    setTrack(initialTrack);
    setSelectedForm(initialFormSelection.selected);
    setCustomForm(initialFormSelection.custom);
    setMeter(initialParsedMeta.meter ?? '');
    setRhyme(initialParsedMeta.rhyme ?? '');
    setRawi(initialParsedMeta.rawi ?? '');
    setTheme(initialParsedMeta.theme ?? '');
    setExtraNote(initialParsedMeta.extraNote ?? '');
    setSpecialty(
      initial
        ? inferPoetrySpecialty(initial)
        : initialTrack === 'iraqi'
        ? 'الشعر الشعبي العراقي'
        : 'الشعر الفصيح'
    );
    setBodyText(initial?.body_text ?? '');
    setExcerpt(initial?.excerpt ?? '');
    setPoetName(initialParsedMeta.poetName ?? initial?.author?.display_name ?? '');
    setAuthorId(initial?.author_id ?? '');
    setCategoryId(defaultCategoryId);
    setStatus(initial?.status ?? 'draft');
    setCoverUrl(initial?.cover_image_url ?? '');
    setCoverCaption(initial?.cover_caption ?? '');
    setPendingCoverBlob(null);
    setScheduledAt(initial?.scheduled_at ? initial.scheduled_at.slice(0, 16) : '');
    setIsFeatured(initial?.is_featured ?? false);
    setIsEditorsPick(initial?.is_editors_pick ?? false);
    setIsVisible(initial?.is_visible ?? true);
    setAllowComments(initial?.allow_comments ?? true);
    setSeoDescription(initial?.seo_description ?? '');
    setShowExcerptOnCover(true);
    setHasLocalDraft(false);
    setDraftRestoredAt(null);
    setDraftLastSavedAt(null);
    setDraftSaveState('idle');
    window.setTimeout(() => {
      draftDeletedRef.current = false;
    }, 300);
    toast('تم حذف المسودة المحلية.', 'info');
  };

  const suggestSpecialtyFor = (nextTrack: PoetryTrack): PoetrySpecialty => {
    if (nextTrack === 'iraqi') return 'الشعر الشعبي العراقي';
    return 'الشعر الفصيح';
  };

  // Non-destructive switching: preserve entered meter/rhyme/rawi in state so switching forms
  // and returning back never wipes out the editor's work.
  const handleTrackChange = (nextTrack: PoetryTrack) => {
    setTrack(nextTrack);
    // Do NOT force a default poetic form when switching track; keep existing choice or غير محدد
    if (selectedForm === 'غير محدد' || !selectedForm) {
      setSelectedForm('غير محدد');
    }
    setCustomForm('');
    setSpecialty(suggestSpecialtyFor(nextTrack));

    const targetSlug = nextTrack === 'iraqi' ? IRAQI_POETRY_CATEGORY_SLUG : 'poetry';
    const matched = categories.find((c) => c.slug.toLowerCase() === targetSlug);
    if (matched) setCategoryId(matched.id);
  };

  const handleFormChange = (nextForm: string) => {
    setSelectedForm(nextForm);
    if (nextForm !== 'أخرى') {
      setCustomForm('');
    }
    setSpecialty(suggestSpecialtyFor(track));
  };

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBodyText((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? bodyText.length;
    const end = el.selectionEnd ?? bodyText.length;
    const next = bodyText.slice(0, start) + snippet + bodyText.slice(end);
    setBodyText(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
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
        title || 'poem'
      );
      if (!asset.public_url) throw new Error('لم يُرجع التخزين رابطاً صالحاً للصورة.');
      const previousUrl = coverUrl;
      setCoverUrl(asset.public_url);
      setPendingCoverBlob(null);
      // Persist updated draft immediately with the permanent public URL
      await saveDraft<PoemDraftData>({
        key: draftKey,
        scope: 'poem',
        ownerId: user.id,
        recordId: initial?.id ?? 'new',
        savedAt: Date.now(),
        baseUpdatedAt: initial?.updated_at ?? null,
        data: { ...latestDraftRef.current.data, coverUrl: asset.public_url },
        coverImage: null,
      });
      toast(
        previousUrl ? 'تم استبدال صورة غلاف القصيدة بنجاح.' : 'تم رفع صورة غلاف القصيدة بنجاح.',
        'success'
      );
      return asset.public_url;
    } catch (err) {
      toast(
        formatSupabaseError(
          err,
          'تعذّر رفع الصورة الآن، لكنها محفوظة محلياً ضمن المسودة ويمكنك إعادة المحاولة.'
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
    // Save image blob locally in IndexedDB BEFORE upload so it is never lost
    setPendingCoverBlob(blobEntry);
    await saveDraft<PoemDraftData>({
      key: draftKey,
      scope: 'poem',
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
    const safeName = `designed-poem-${Date.now()}.jpg`;
    const blobEntry: StoredCoverBlob = {
      blob,
      fileName: safeName,
      mimeType: blob.type || 'image/jpeg',
    };
    if (!originalCoverUrl && coverUrl) {
      setOriginalCoverUrl(coverUrl);
    }
    if (!result.approve) {
      toast('تم تجهيز النسخة المصممة دون اعتمادها على القصيدة. اضغط «اعتماد وحفظ كنسخة» لاعتمادها.', 'info');
      return;
    }
    setPendingCoverBlob(blobEntry);
    setDesignEditorOpen(false);
    await saveDraft<PoemDraftData>({
      key: draftKey,
      scope: 'poem',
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

  const handleRemoveCover = () => {
    setCoverUrl('');
    setCoverCaption('');
    setPendingCoverBlob(null);
    toast('تم حذف صورة الغلاف والعودة إلى التصميم الأدبي الافتراضي.', 'info');
  };

  const selectedAuthorName = authors.find((a) => a.id === authorId)?.display_name;
  const effectivePoetName = poetName.trim() || selectedAuthorName || undefined;

  const currentMeta = useMemo(
    () => ({
      poetName: poetName.trim() || undefined,
      meter: showMeterField ? meter.trim() || undefined : undefined,
      rhyme: showRhymeFields ? rhyme.trim() || undefined : undefined,
      rawi: showRhymeFields ? rawi.trim() || undefined : undefined,
      theme: theme.trim() || undefined,
      specialty,
      extraNote: extraNote.trim() || undefined,
    }),
    [poetName, showMeterField, meter, showRhymeFields, rhyme, rawi, theme, specialty, extraNote]
  );

  const handleSave = async (targetStatus: ArticleStatus) => {
    if (savingRef.current) return;
    if (!user) {
      toast('انتهت جلسة تسجيل الدخول. يرجى تسجيل الدخول مجدداً.', 'error');
      return;
    }
    if (uploadingCover) {
      toast('انتظر حتى يكتمل رفع الصورة أولاً.', 'info');
      return;
    }
    if (title.trim().length < 2) {
      toast('يرجى إدخال عنوان القصيدة.', 'error');
      return;
    }
    if (selectedForm === 'أخرى' && !customForm.trim()) {
      toast('يرجى كتابة اسم الشكل الشعري المخصّص.', 'error');
      return;
    }

    const effectiveStatus: ArticleStatus =
      !canPublish && (targetStatus === 'published' || targetStatus === 'archived')
        ? 'in_review'
        : targetStatus;

    if (effectiveStatus === 'published' && bodyText.trim().length === 0) {
      toast('لا يمكن نشر قصيدة فارغة. اكتب نص القصيدة أولاً.', 'error');
      return;
    }

    const autoExcerpt =
      excerpt.trim() ||
      bodyText
        .split('\n')
        .map((line) => line.replace(HEMISTICH_SEPARATOR, ' … ').trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(' / ')
        .slice(0, 180);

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
      // If a cropped cover image is still saved locally (e.g., previous offline/failed upload), upload it first
      if (pendingCoverBlob?.blob) {
        const uploadedUrl = await uploadProcessedCover(pendingCoverBlob);
        if (!uploadedUrl) {
          return;
        }
        resolvedCoverUrl = uploadedUrl;
      }

      const saved = await saveArticle({
        id: initial?.id,
        slug: initial?.slug,
        existingPublishedAt: initial?.published_at,
        title,
        subtitle: formatPoemMetaSubtitle(currentMeta),
        excerpt: autoExcerpt,
        cover_image_url: resolvedCoverUrl,
        cover_caption: coverCaption,
        author_id: authorId || null,
        category_id: categoryId || null,
        kind: 'poem',
        poetry_type: effectivePoetryType,
        poet_id: ownerLinkType === 'poet' ? poetId || null : null,
        figure_id: ownerLinkType === 'figure' ? figureId || null : null,
        source_ref: sourceRef || null,
        rights_status: rightsStatus || 'user_supplied',
        rights_note: rightsNote || null,
        internal_source_url: internalSourceUrl || null,
        body_text: bodyText,
        status: effectiveStatus,
        is_featured: canPublish ? isFeatured : false,
        is_editors_pick: canPublish ? isEditorsPick : false,
        is_visible: resolvedIsVisible,
        allow_comments: allowComments,
        scheduled_at: canPublish ? scheduledAt || null : null,
        seo_title: title.trim() || undefined,
        seo_description: seoDescription.trim() || autoExcerpt || undefined,
        blocks: [],
        actorId: user.id,
      });

      if (!saved?.id || saved.status !== effectiveStatus) {
        throw new Error('لم يؤكّد الخادم حفظ القصيدة بالحالة المطلوبة.');
      }

      // Delete local draft ONLY after successful publishing (non-blocking on IndexedDB)
      if (effectiveStatus === 'published') {
        draftDeletedRef.current = true;
        setHasLocalDraft(false);
        setDraftRestoredAt(null);
        void deleteDraft(draftKey);
      } else {
        void persistDraftNow(true);
      }

      // Persist independent template snapshot keyed by saved poem ID & slug
      if (templateSnapshot) {
        const snapRes = saveArticleTemplateSnapshot(
          { id: saved.id, slug: saved.slug },
          templateSnapshot
        );
        if (!snapRes.ok) {
          toast(
            snapRes.error || 'حُفظت القصيدة لكن تعذّر حفظ تصميم القالب محلياً في المتصفح.',
            'info'
          );
        }
      }

      setStatus(saved.status);
      setIsVisible(saved.is_visible);

      toast(
        effectiveStatus === 'published'
          ? 'تم نشر القصيدة بنجاح.'
          : effectiveStatus === 'in_review'
          ? 'أُرسلت القصيدة إلى مراجعة الشعر.'
          : 'تم حفظ مسودة القصيدة بنجاح.',
        'success'
      );
      onSaved(saved);
    } catch (err) {
      // Keep local draft intact on any failure
      void persistDraftNow(true);
      toast(formatSupabaseError(err, 'تعذّر حفظ القصيدة — تم الاحتفاظ بمسودتك المحلية بأمان.'), 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
      setSavingAction(null);
    }
  };

  const handleAddReview = async (decisionOverride?: EditorialDecision) => {
    if (!initial?.id || !user || !canPublish || submittingReview) return;
    const decision = decisionOverride ?? reviewDecision;
    setSubmittingReview(true);
    try {
      const created = await createEditorialReview(initial.id, user.id, decision, reviewNote);
      setReviews((prev) => [created, ...prev]);
      setReviewNote('');
      if (decision === 'changes_requested') {
        setStatus('draft');
        await handleSave('draft');
        return;
      }
      if (decision === 'rejected') {
        setStatus('archived');
      }
      toast('تم تسجيل قرار المراجعة للقصيدة.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ قرار المراجعة.'), 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const selectedCategorySlug = categories.find((c) => c.id === categoryId)?.slug;

  return (
    <div className="space-y-5 animate-soft-enter">
      {/* Top Bar */}
      <div className="ios-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
            <Feather className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-ink truncate">
              {initial ? 'تحرير القصيدة' : 'قصيدة جديدة'}
            </h2>
            <p className="text-xs text-ink-muted truncate">
              محرر شعر مستقل · يحفظ الأبيات والحروف العراقية (گ چ ژ پ) كما هي دون تصحيح
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTemplateStudioOpen(true)}
            className="ios-tap min-h-[40px] px-3.5 rounded-full bg-surface-subtle hairline text-xs font-medium text-ink hover:text-accent inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-accent" />
            <span>{templateSnapshot ? `القالب: ${templateSnapshot.name}` : 'القوالب والتصميم'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="ios-tap min-h-[40px] px-4 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            {preview ? <PenLine className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{preview ? 'العودة للمحرر' : 'معاينة القارئ'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSave('draft')}
            disabled={saving || uploadingCover}
            className="ios-tap min-h-[40px] px-4 rounded-full bg-surface-subtle text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
          >
            {savingAction === 'draft'
              ? 'جارٍ حفظ المسودة...'
              : initial?.status === 'published'
              ? 'إرجاع لمسودة'
              : 'حفظ مسودة'}
          </button>
          {!canPublish ? (
            <button
              type="button"
              onClick={() => void handleSave('in_review')}
              disabled={saving || uploadingCover}
              className="ios-tap min-h-[40px] px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{saving ? 'جارٍ الإرسال...' : 'إرسال للمراجعة'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSave('published')}
              disabled={saving || uploadingCover}
              className="ios-tap min-h-[40px] px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving
                ? savingAction === 'published'
                  ? 'جارٍ النشر...'
                  : 'جارٍ الحفظ...'
                : initial?.status === 'published'
                ? 'حفظ التعديلات'
                : 'موافقة ونشر'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3 text-xs text-ink-muted hover:text-ink cursor-pointer"
          >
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

      {preview ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 max-w-5xl mx-auto">
            <p className="text-xs text-ink-muted">
              {templateSnapshot
                ? `معاينة وفق النسخة المستقلة للقالب «${templateSnapshot.name}»`
                : 'معاينة القصيدة بالنسق الأدبي القياسي'}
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
                  title: title || 'عنوان القصيدة',
                  subtitle: specialty,
                  excerpt,
                  categoryName: isIraqi ? 'الشعر الشعبي العراقي' : 'الشعر الفصيح',
                  kindLabel: effectivePoetryType,
                  authorName: effectivePoetName,
                  dateIso: initial?.published_at || new Date().toISOString(),
                  coverUrl: effectiveCoverUrl,
                  coverCaption,
                  isPoem: true,
                  poetryType: effectivePoetryType,
                  poemBody: bodyText,
                  categorySlug: selectedCategorySlug,
                }}
              />
            </div>
          ) : (
            <div
              className={`mx-auto ios-card-lg p-6 sm:p-10 space-y-6 ${
                previewViewport === 'mobile' ? 'max-w-[390px] shadow-lg' : 'max-w-3xl'
              }`}
            >
              <div className="text-center space-y-2">
                <p className="text-xs font-semibold text-accent">{specialty}</p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">
                  {title || 'عنوان القصيدة'}
                </h1>
              </div>
              <figure className="space-y-2">
                <PoemCover
                  title={title || 'عنوان القصيدة'}
                  poetName={effectivePoetName}
                  excerpt={showExcerptOnCover ? excerpt : ''}
                  coverUrl={effectiveCoverUrl}
                  poetryType={effectivePoetryType}
                  categorySlug={selectedCategorySlug}
                  isIraqi={isIraqi}
                  variant="hero"
                  className="rounded-2xl shadow-sm"
                />
                {effectiveCoverUrl && coverCaption && (
                  <figcaption className="text-xs text-ink-muted text-center">
                    {coverCaption}
                  </figcaption>
                )}
              </figure>
              <PoemView
                title={title || 'عنوان القصيدة'}
                body={bodyText}
                poetryType={effectivePoetryType}
                poetName={effectivePoetName}
                categorySlug={selectedCategorySlug}
                meta={currentMeta}
                showRightsNotice
              />
            </div>
          )}
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Primary Writing Column */}
          <div className="lg:col-span-8 space-y-4">
            {/* Title + Track Selector */}
            <div className="ios-card p-4 sm:p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink-muted">عنوان القصيدة *</label>
                <input
                  type="text"
                  dir="rtl"
                  lang={isIraqi ? 'ar-IQ' : 'ar'}
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="none"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="اكتب عنوان القصيدة..."
                  className="w-full min-h-[48px] px-4 rounded-xl bg-canvas hairline text-lg sm:text-xl font-bold text-ink outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-ink-muted">نوع الشعر</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleTrackChange('classical')}
                    className={`ios-tap min-h-[44px] px-3 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                      track === 'classical'
                        ? 'bg-accent text-white border-accent'
                        : 'bg-canvas text-ink-secondary border-divider hover:text-ink'
                    }`}
                  >
                    الشعر الفصيح
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTrackChange('iraqi')}
                    className={`ios-tap min-h-[44px] px-3 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                      track === 'iraqi'
                        ? 'bg-amber-700 text-white border-amber-700'
                        : 'bg-canvas text-ink-secondary border-divider hover:text-ink'
                    }`}
                  >
                    الشعر الشعبي العراقي
                  </button>
                </div>
              </div>
            </div>

            {/* Verse Writing Area */}
            <div className="ios-card p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-bold text-ink">نص القصيدة</label>
                <span className="text-[11px] text-ink-muted">
                  {isIraqi ? 'اللهجة العراقية محفوظة حرفياً' : 'التصحيح التلقائي معطّل'}
                </span>
              </div>

              {/* Compact poetry toolbar — only relevant tools */}
              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-surface-subtle hairline">
                <button
                  type="button"
                  onClick={() => insertSnippet(` ${HEMISTICH_SEPARATOR} `)}
                  title={
                    isVerticalForm
                      ? 'فصل الصدر عن العجز داخل البيت الواحد'
                      : 'اختياري: فصل شطرين في السطر نفسه'
                  }
                  className={`ios-tap inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer border transition-colors ${
                    isVerticalForm
                      ? 'bg-surface border-accent/40 text-accent'
                      : 'bg-surface border-divider text-ink-secondary hover:text-ink'
                  }`}
                >
                  <SplitSquareHorizontal className="w-3.5 h-3.5" />
                  <span>فاصل صدر وعجز{!isVerticalForm ? ' (اختياري)' : ''}</span>
                </button>

                <span className="text-[11px] text-ink-muted mr-1">حروف عراقية:</span>
                {IRAQI_EXTRA_LETTERS.map((item) => (
                  <button
                    key={item.char}
                    type="button"
                    onClick={() => insertSnippet(item.char)}
                    title={item.label}
                    aria-label={item.label}
                    className="ios-tap w-9 h-9 rounded-lg bg-surface hairline text-base font-bold text-ink hover:text-accent hover:border-accent/40 cursor-pointer"
                  >
                    {item.char}
                  </button>
                ))}
              </div>

              <textarea
                ref={textareaRef}
                dir="rtl"
                lang={isIraqi ? 'ar-IQ' : 'ar'}
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                rows={14}
                placeholder={
                  isVerticalForm
                    ? `اكتب أبيات القصيدة هنا...\nللفصل بين الصدر والعجز اضغط زر «فاصل صدر وعجز» (${HEMISTICH_SEPARATOR}).`
                    : 'اكتب مقاطع القصيدة كما هي، مع ترك سطر فارغ بين كل مقطع وآخر...'
                }
                className="w-full min-h-[320px] p-4 rounded-xl bg-canvas hairline poem-verse text-lg sm:text-xl leading-[2.05] text-ink outline-none focus:border-accent resize-y"
              />

              <p className="text-[11px] leading-relaxed text-ink-muted">
                {isIraqi
                  ? 'التصحيح الإملائي التلقائي معطّل حفاظاً على اللهجة العراقية وترتيب الأبيات وحروف گ، چ، ژ، پ.'
                  : 'يُحفظ ترتيب الأسطر والفراغات بين المقاطع والتشكيل كما تكتبها تماماً. فاصل صدر وعجز اختياري ولا يُفرض على شعر التفعيلة (الحر) أو قصيدة النثر.'}
              </p>
            </div>

            {/* Dedicated Literary Poem Cover Studio */}
            <div className="ios-card p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
                    <ImageIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-ink">غلاف القصيدة الأدبي</h3>
                    <p className="text-[11px] text-ink-muted">
                      تظهر نصوص العنوان والشاعر والمقتطف فوق التصميم وتبقى قابلة للتعديل في أي وقت
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCoverPreviewMode('hero')}
                    className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                      coverPreviewMode === 'hero'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    صفحة القصيدة
                  </button>
                  <button
                    type="button"
                    onClick={() => setCoverPreviewMode('card')}
                    className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                      coverPreviewMode === 'card'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    البطاقة
                  </button>
                </div>
              </div>

              {/* Live Cover Preview */}
              <div className={coverPreviewMode === 'card' ? 'max-w-md mx-auto' : ''}>
                <PoemCover
                  title={title || 'عنوان القصيدة'}
                  poetName={effectivePoetName}
                  excerpt={showExcerptOnCover ? excerpt : ''}
                  coverUrl={effectiveCoverUrl}
                  poetryType={effectivePoetryType}
                  categorySlug={selectedCategorySlug}
                  isIraqi={isIraqi}
                  variant={coverPreviewMode}
                  showExcerpt={showExcerptOnCover}
                  className="rounded-2xl shadow-sm"
                />
              </div>

              {/* Cover Excerpt Input (optional live overlay) */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-ink-muted">
                    مقتطف اختياري من القصيدة (يظهر على الغلاف والبطاقة)
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showExcerptOnCover}
                      onChange={(e) => setShowExcerptOnCover(e.target.checked)}
                      className="accent-[var(--brand-accent)]"
                    />
                    <span>إظهار المقتطف في المعاينة</span>
                  </label>
                </div>
                <textarea
                  rows={2}
                  dir="rtl"
                  lang={isIraqi ? 'ar-IQ' : 'ar'}
                  spellCheck={false}
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  placeholder="بيت أو سطر شعري مختار ليظهر فوق الغلاف (يُترك فارغاً إن أردت غلافاً أكثر هدوءاً)..."
                  className="w-full p-3 rounded-xl bg-canvas hairline poem-verse text-sm sm:text-base text-ink outline-none focus:border-accent"
                />
              </div>

              {/* Upload / Replace / Remove Controls */}
              <div className="space-y-2.5 pt-2 border-t border-divider">
                {pendingCoverBlob && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-amber-800 dark:text-amber-300 font-medium">
                      صورة الغلاف محفوظة محلياً في المسودة ولم تُرفع إلى التخزين بعد.
                    </span>
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => void uploadProcessedCover(pendingCoverBlob)}
                      className="px-3 py-1 rounded-full bg-amber-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {uploadingCover ? 'جارٍ الرفع...' : 'رفع الصورة الآن'}
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <label className="ios-tap min-h-[40px] px-4 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-accent-hover transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingCover
                        ? 'جارٍ رفع الصورة...'
                        : effectiveCoverUrl
                        ? 'استبدال صورة الغلاف'
                        : 'رفع صورة غلاف'}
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
                      onClick={() => setDesignEditorOpen(true)}
                      disabled={uploadingCover}
                      className="ios-tap min-h-[40px] px-4 rounded-full bg-surface-subtle hairline text-ink hover:text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
                      className="ios-tap min-h-[40px] px-3.5 rounded-full bg-surface-subtle text-ink-secondary hover:text-ink text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>العودة للأصل</span>
                    </button>
                  )}

                  {isFounder && (
                    <button
                      type="button"
                      onClick={() => setGlobalMediaOpen(true)}
                      className="ios-tap min-h-[40px] px-4 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>استوديو الصور العالمي / AI</span>
                    </button>
                  )}

                  {effectiveCoverUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveCover}
                      disabled={uploadingCover}
                      className="ios-tap min-h-[40px] px-4 rounded-full bg-red-500/10 text-red-700 dark:text-red-400 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-red-500/15 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف الصورة</span>
                    </button>
                  )}

                  <span className="text-[11px] text-ink-muted mr-auto">
                    {pendingCoverBlob
                      ? 'صورة محفوظة محلياً (قيد الرفع)'
                      : coverUrl
                      ? 'صورة مخصّصة مرفوعة'
                      : 'يُستخدم حالياً التصميم الافتراضي لهوية مجلة المساحة'}
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-2.5">
                  <input
                    type="url"
                    dir="ltr"
                    value={coverUrl}
                    onChange={(e) => {
                      setCoverUrl(e.target.value);
                      if (e.target.value.trim()) setPendingCoverBlob(null);
                    }}
                    placeholder="أو ألصق رابط صورة مباشرة https://..."
                    className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none focus:border-accent"
                  />
                  <input
                    type="text"
                    value={coverCaption}
                    onChange={(e) => setCoverCaption(e.target.value)}
                    placeholder="وصف أو مصدر الصورة (اختياري)..."
                    className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>
                <p className="text-[11px] text-ink-muted">
                  يمكنك رفع أي صورة من جهازك (JPG / PNG / WebP / AVIF) وسيتم ضبطها وقصّها وتحسين حجمها تلقائياً لتناسب الغلاف والبطاقة دون الحاجة لتعديلها مسبقاً.
                </p>
              </div>
            </div>

            {/* Collapsible Optional Publishing Details */}
            <div className="ios-card overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <span>خيارات النشر الإضافية (اختيارية)</span>
                {showAdvanced ? (
                  <ChevronUp className="w-4 h-4 text-ink-muted" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-ink-muted" />
                )}
              </button>

              {showAdvanced && (
                <div className="px-4 sm:px-5 pb-5 pt-2 space-y-4 border-t border-divider">
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-muted">ملاحظة تعريفية قصيرة أسفل العنوان (اختياري)</label>
                    <input
                      type="text"
                      spellCheck={false}
                      value={extraNote}
                      onChange={(e) => setExtraNote(e.target.value)}
                      placeholder="مثال: من ديوان قيد الإعداد · بغداد 2026"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-muted">وصف مختصر لمحركات البحث (اختياري)</label>
                    <textarea
                      rows={2}
                      value={seoDescription}
                      onChange={(e) => setSeoDescription(e.target.value)}
                      className="w-full p-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                    />
                  </div>

                  {canPublish && (
                    <div className="space-y-1.5">
                      <label className="text-xs text-ink-muted">جدولة النشر (اختياري)</label>
                      <input
                        type="datetime-local"
                        dir="ltr"
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap gap-4 pt-2 border-t border-divider text-xs text-ink-secondary">
                    {canPublish && (
                      <>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isFeatured}
                            onChange={(e) => setIsFeatured(e.target.checked)}
                            className="accent-[var(--brand-accent)]"
                          />
                          <span>قصيدة مميزة</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isEditorsPick}
                            onChange={(e) => setIsEditorsPick(e.target.checked)}
                            className="accent-[var(--brand-accent)]"
                          />
                          <span>اختيار هيئة التحرير</span>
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
                          <span>مرئية للقرّاء</span>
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
              )}
            </div>
          </div>

          {/* Poetry Metadata & Review Column */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="ios-card p-4 sm:p-5 space-y-4">
              <h3 className="text-sm font-bold text-ink">بيانات القصيدة</h3>

              {/* Manual Poet Name (supports classical, historical, and external poets) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-ink-muted">اسم الشاعر</label>
                  <button
                    type="button"
                    onClick={() => setImportModalOpen(true)}
                    className="text-[11px] font-bold text-accent hover:underline cursor-pointer"
                  >
                    بحث / استيراد قصيدة
                  </button>
                </div>
                <input
                  type="text"
                  dir="rtl"
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="none"
                  value={poetName}
                  onChange={(e) => setPoetName(e.target.value)}
                  placeholder="مثال: مظفر النواب، بدر شاكر السياب، نازك الملائكة، محمد مهدي الجواهري"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                />
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  يُكتب اسم الشاعر بحرية دون الحاجة إلى حساب مسجّل أو ربطه بالمشرف الذي أدخل النص.
                </p>
              </div>

              {/* Owner Link Mode: Poet OR Historical / Cultural Figure */}
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-muted">نوع الربط في الموسوعة</label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-subtle hairline">
                    <button
                      type="button"
                      onClick={() => {
                        setOwnerLinkType('poet');
                        setFigureId('');
                      }}
                      className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        ownerLinkType === 'poet'
                          ? 'bg-accent text-white shadow-sm'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      ربط القصيدة بشاعر
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOwnerLinkType('figure');
                        setPoetId('');
                      }}
                      className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        ownerLinkType === 'figure'
                          ? 'bg-accent text-white shadow-sm'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      ربط القصيدة بشخصية
                    </button>
                  </div>
                </div>

                {ownerLinkType === 'poet' ? (
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-muted">
                      ربط بملف الشاعر في موسوعة الشعراء (اختياري)
                    </label>
                    <select
                      value={poetId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setPoetId(nextId);
                        if (nextId) setFigureId('');
                        const picked = encyclopediaPoets.find((p) => p.id === nextId);
                        if (picked && !poetName.trim()) {
                          setPoetName(picked.full_name);
                        }
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                    >
                      <option value="">بدون ربط بموسوعة الشعراء</option>
                      {encyclopediaPoets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name} {p.era && p.era !== 'غير محدد' ? `(${p.era})` : ''}
                        </option>
                      ))}
                    </select>
                    {!poetId && poetName.trim() && (
                      <p className="text-[11px] text-amber-800 dark:text-amber-300">
                        الشاعر «{poetName.trim()}» غير مرتبط بملف في موسوعة الشعراء بعد. اختره من القائمة أعلاه أو{' '}
                        <a href="/admin?tab=poets" target="_blank" rel="noreferrer" className="underline font-semibold">
                          أضفه / استورده من موسوعة الشعراء
                        </a>.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="text-xs text-ink-muted">
                      اختر الشخصية من موسوعة الشخصيات المنشورة
                    </label>

                    {selectedFigure && (
                      <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-accent-soft/60 border border-accent/30">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {selectedFigure.avatar_url ? (
                            <img
                              src={selectedFigure.avatar_url}
                              alt={selectedFigure.full_name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-full object-cover hairline shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-surface-subtle hairline flex items-center justify-center text-ink-muted shrink-0">
                              <UserRound className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-ink truncate">{selectedFigure.full_name}</p>
                            <p className="text-[11px] text-ink-muted truncate">
                              {selectedFigure.primary_role || selectedFigure.nationality || 'شخصية من الموسوعة'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setFigureId('')}
                          className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:underline shrink-0 cursor-pointer"
                        >
                          إزالة الربط
                        </button>
                      </div>
                    )}

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={figureSearch}
                        onChange={(e) => setFigureSearch(e.target.value)}
                        placeholder="ابحث باسم الشخصية..."
                        className="w-full min-h-[38px] pr-9 pl-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                      />
                    </div>

                    <div className="max-h-52 overflow-y-auto divide-y divide-[var(--border-hairline)] rounded-xl bg-canvas hairline">
                      {filteredFigures.length === 0 ? (
                        <div className="p-3 text-center text-[11px] text-ink-muted space-y-1.5">
                          <p>لا توجد شخصية منشورة مطابقة للبحث.</p>
                          <a
                            href="/admin?tab=figures"
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block text-accent underline font-semibold"
                          >
                            فتح موسوعة الشخصيات لإنشاء شخصية جديدة
                          </a>
                        </div>
                      ) : (
                        filteredFigures.map((fig) => {
                          const isSelected = fig.id === figureId;
                          return (
                            <button
                              key={fig.id}
                              type="button"
                              onClick={() => {
                                setFigureId(fig.id);
                                setPoetId('');
                                setPoetName(fig.full_name);
                              }}
                              className={`w-full flex items-center gap-2.5 px-3 py-2 text-right transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-accent-soft text-accent'
                                  : 'hover:bg-surface-subtle text-ink'
                              }`}
                            >
                              {fig.avatar_url ? (
                                <img
                                  src={fig.avatar_url}
                                  alt={fig.full_name}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-8 h-8 rounded-full object-cover hairline shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-surface-subtle hairline flex items-center justify-center text-ink-muted shrink-0">
                                  <UserRound className="w-3.5 h-3.5" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold truncate">{fig.full_name}</p>
                                <p className="text-[10.5px] text-ink-muted truncate">
                                  {[fig.primary_role, fig.nationality].filter(Boolean).join(' · ') || 'شخصية ثقافية / تاريخية'}
                                </p>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {rightsStatus && (
                  <p className="text-[10px] text-ink-muted">
                    حالة الحقوق المسجّلة داخلياً: {rightsStatus}
                  </p>
                )}
              </div>

              {/* Optional Linked Registered Author Account */}
              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">
                  ربط بحساب كاتب مسجّل (اختياري)
                </label>
                <select
                  value={authorId}
                  onChange={(e) => setAuthorId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="">بدون ربط بحساب (شاعر خارجي / تاريخي أو اسم يدوي)</option>
                  {availableAuthors.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.display_name}
                    </option>
                  ))}
                </select>
                {!canPublish && availableAuthors.length === 0 && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    يمكنك كتابة اسمك أعلاه وإرسال القصيدة للمراجعة؛ ولن يُربط النص بحساب آخر تلقائياً.
                  </p>
                )}
              </div>

              {/* Optional Form */}
              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">شكل القصيدة (اختياري)</label>
                <select
                  value={selectedForm}
                  onChange={(e) => handleFormChange(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  {formOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {selectedForm === 'أخرى' && (
                  <input
                    type="text"
                    spellCheck={false}
                    value={customForm}
                    onChange={(e) => setCustomForm(e.target.value)}
                    placeholder="اكتب الشكل الشعري..."
                    className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                )}
                {!showMeterField && !showRhymeFields && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    {isIraqi
                      ? 'لا تُفرض حقول البحر أو القافية الموحّدة على هذا الشكل الشعبي، وتبقى القيم المدخلة سابقاً محفوظة إذا عدت لشكل آخر.'
                      : 'في شعر التفعيلة (الحر) وقصيدة النثر والأشكال الأخرى تُخفى حقول البحر والقافية والروي ولا يُفرض فصل صدر وعجز؛ وتبقى أي قيم أدخلتها سابقاً محفوظة مؤقتاً أثناء التبديل.'}
                  </p>
                )}
              </div>

              {/* Conditional Arabic Meter (ONLY for classical vertical poems) */}
              {showMeterField && (
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-muted">البحر الشعري (اختياري)</label>
                  <select
                    value={meter}
                    onChange={(e) => setMeter(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                  >
                    <option value="">غير محدد</option>
                    {ARABIC_METERS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Conditional Rhyme & Rawi */}
              {showRhymeFields && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-muted">القافية</label>
                    <input
                      type="text"
                      spellCheck={false}
                      value={rhyme}
                      onChange={(e) => setRhyme(e.target.value)}
                      placeholder="مثال: النون"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-muted">الروي</label>
                    <input
                      type="text"
                      spellCheck={false}
                      value={rawi}
                      onChange={(e) => setRawi(e.target.value)}
                      placeholder="مثال: ر"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </div>
                </div>
              )}

              {/* Theme */}
              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">موضوع القصيدة</label>
                <select
                  value={themeOptions.includes(theme) ? theme : theme ? '__custom__' : ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '__custom__') return;
                    setTheme(v);
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="">اختر موضوعاً (اختياري)</option>
                  {themeOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  {theme && !themeOptions.includes(theme) && (
                    <option value="__custom__">{theme}</option>
                  )}
                </select>
                <input
                  type="text"
                  spellCheck={false}
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                  placeholder="أو اكتب موضوعاً آخر..."
                  className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                />
              </div>

              {/* Editorial Poetry Specialty */}
              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">الاختصاص التحريري</label>
                <select
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value as PoetrySpecialty)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  {POETRY_SPECIALTIES.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </select>
              </div>

              {/* Category */}
              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">القسم في الموقع</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="">بدون قسم</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_ar}
                    </option>
                  ))}
                </select>
              </div>

              {canPublish && (
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-muted">حالة النشر</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ArticleStatus)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                  >
                    <option value="draft">مسودة</option>
                    <option value="in_review">قيد مراجعة الشعر</option>
                    <option value="published">منشور</option>
                    <option value="archived">مؤرشف</option>
                  </select>
                </div>
              )}

              {!canPublish && (
                <div className="pt-2 border-t border-divider">
                  <button
                    type="button"
                    onClick={() => handleSave('in_review')}
                    disabled={saving || uploadingCover}
                    className="ios-tap w-full min-h-[44px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'جارٍ الإرسال...' : 'إرسال القصيدة للمراجعة'}
                  </button>
                </div>
              )}
            </div>

            {/* Independent Poetry Review Panel */}
            {initial?.id && (canPublish || reviews.length > 0) && (
              <div className="ios-card p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-bold text-ink">مراجعة الشعر وملاحظات المحرر</h3>
                {canPublish && (
                  <div className="space-y-2.5 pb-3 border-b border-divider">
                    <select
                      value={reviewDecision}
                      onChange={(e) => setReviewDecision(e.target.value as EditorialDecision)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                    >
                      <option value="approved">موافقة تحريرية على القصيدة</option>
                      <option value="changes_requested">طلب تعديل وإعادة للشاعر</option>
                      <option value="rejected">رفض / أرشفة</option>
                    </select>
                    <textarea
                      rows={3}
                      spellCheck={false}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="ملاحظة للشاعر حول الوزن أو اللغة أو الصورة أو الصياغة..."
                      className="w-full p-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submittingReview || saving}
                        onClick={() => handleAddReview()}
                        className="ios-tap flex-1 min-h-[38px] rounded-full bg-accent-soft text-accent text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {submittingReview ? 'جارٍ الحفظ...' : 'تسجيل الملاحظة'}
                      </button>
                      <button
                        type="button"
                        disabled={submittingReview || saving}
                        onClick={() => handleAddReview('changes_requested')}
                        className="ios-tap min-h-[38px] px-3.5 rounded-full bg-surface-subtle text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
                      >
                        إرجاع للتعديل
                      </button>
                    </div>
                  </div>
                )}

                {reviews.length === 0 ? (
                  <p className="text-xs text-ink-muted">لا توجد ملاحظات مسجّلة على هذه القصيدة بعد.</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {reviews.map((r) => (
                      <div key={r.id} className="p-3 rounded-xl bg-canvas hairline space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-accent">
                            {editorialDecisionLabel(r.decision)}
                          </span>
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

      {cropFile && (
        <ImageCropModal
          file={cropFile}
          defaultPresetId="16:9"
          title="تجهيز وقص غلاف القصيدة"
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
              imageTitle={title || 'غلاف القصيدة'}
              defaultHeadline={title}
              defaultSubtitle={effectivePoetName || excerpt.slice(0, 70)}
              onSaveVersion={handleSaveDesignedCover}
              onClose={() => setDesignEditorOpen(false)}
            />
          </div>
        </div>
      )}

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
                initialContent={excerpt || bodyText.slice(0, 400)}
                initialContentType="poem"
                mode="cover"
                compact
                linkedContentId={initial?.id}
                linkedContentType="poem"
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
        isPoemEditor
        previewData={{
          title: title || 'عنوان القصيدة',
          subtitle: specialty,
          excerpt,
          categoryName: isIraqi ? 'الشعر الشعبي العراقي' : 'الشعر الفصيح',
          kindLabel: effectivePoetryType,
          authorName: effectivePoetName,
          dateIso: initial?.published_at || new Date().toISOString(),
          coverUrl: effectiveCoverUrl,
          coverCaption,
          isPoem: true,
          poetryType: effectivePoetryType,
          poemBody: bodyText,
          categorySlug: selectedCategorySlug,
        }}
        onApplyTemplate={(snapshot) => {
          setTemplateSnapshot(snapshot);
          if (initial?.id || initial?.slug) {
            saveArticleTemplateSnapshot({ id: initial?.id, slug: initial?.slug }, snapshot);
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

      <PoemImportModal
        open={importModalOpen}
        poets={encyclopediaPoets}
        defaultPoetName={poetName}
        onClose={() => setImportModalOpen(false)}
        onApply={(data) => {
          if (data.title) setTitle(data.title);
          if (data.poetName) setPoetName(data.poetName);
          if (data.poetId) setPoetId(data.poetId);
          setBodyText(data.bodyText);
          if (data.meter) setMeter(data.meter);
          if (data.theme) setTheme(data.theme);
          if (data.sourceRef) setSourceRef(data.sourceRef);
          setRightsStatus(data.rightsStatus);
          setRightsNote(data.rightsNote);
          if (data.internalSourceUrl) setInternalSourceUrl(data.internalSourceUrl);
          toast('تم إدراج القصيدة وبيانات الحقوق الداخلية في المحرر الحالي.', 'success');
        }}
      />
    </div>
  );
}
