import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  Feather,
  FileCheck2,
  History,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { saveArticle } from '../../services/adminService';
import {
  cancelSmartEditorJob,
  createSmartEditorJob,
  getSmartEditorJob,
  listSmartEditorJobs,
  retrySmartEditorJob,
  saveSmartEditorJobDraft,
  stepSmartEditorJob,
} from '../../services/aiService';
import { mergeSourcesBlock } from '../../lib/articleLinks';
import { rememberSmartEditorArticleId } from '../../lib/adminContent';
import { formatSupabaseError, supabase } from '../../lib/supabase';
import { sanitizeUrl } from '../../lib/utils';
import {
  AI_TASK_TYPE_OPTIONS,
  type AiChatMessage,
  type AiContentTaskType,
  type AiEditorJobRecord,
  type AiEditorJobStatus,
  type SmartEditorBlock,
  type SmartEditorGeneratedDraft,
  type SmartEditorSource,
} from '../../lib/aiTypes';
import { SmartEditorMediaStudio } from './SmartEditorMediaStudio';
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
      ...(b.block_type === 'image'
        ? { url: b.url, alt: b.alt, caption: b.caption }
        : {}),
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

const RECOVERY_STORAGE_PREFIX = 'almasaha_smart_editor_recovery_v2';
const HISTORY_CACHE_PREFIX = 'almasaha_smart_editor_history_v1';
const LEGACY_RECOVERY_KEY = 'almasaha_smart_editor_recovery_v1';
const MAX_VERSION_SNAPSHOTS = 8;
const MAX_CACHED_JOBS = 60;

interface DraftVersionSnapshot {
  id: string;
  label: string;
  createdAt: string;
  draft: SmartEditorGeneratedDraft;
}

interface LocalRecoveryBackup {
  activeJobId?: string | null;
  taskType?: AiContentTaskType;
  prompt?: string;
  length?: 'short' | 'medium' | 'long' | 'research_10k' | 'research_15k';
  targetWords?: number;
  preferredCategorySlug?: string;
  toneNote?: string;
  draft?: SmartEditorGeneratedDraft | null;
  versionHistory?: DraftVersionSnapshot[];
  updatedAt: string;
}

function getRecoveryKey(userId: string | undefined): string | null {
  return userId ? `${RECOVERY_STORAGE_PREFIX}:${userId}` : null;
}

function getHistoryCacheKey(userId: string | undefined): string | null {
  return userId ? `${HISTORY_CACHE_PREFIX}:${userId}` : null;
}

function readLocalRecovery(userId: string | undefined): LocalRecoveryBackup | null {
  const key = getRecoveryKey(userId);
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(key) || window.localStorage.getItem(LEGACY_RECOVERY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalRecoveryBackup;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalRecovery(userId: string | undefined, data: LocalRecoveryBackup | null): void {
  const key = getRecoveryKey(userId);
  if (!key) return;
  try {
    if (!data) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Non-fatal quota / storage error
  }
}

function readCachedJobs(userId: string | undefined): AiEditorJobRecord[] {
  const key = getHistoryCacheKey(userId);
  if (!key) return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is AiEditorJobRecord =>
        Boolean(item && typeof item === 'object' && typeof (item as AiEditorJobRecord).id === 'string')
      )
      .filter((item) => !item.ownerUserId || item.ownerUserId === userId);
  } catch {
    return [];
  }
}

function writeCachedJobs(userId: string | undefined, jobs: AiEditorJobRecord[]): void {
  const key = getHistoryCacheKey(userId);
  if (!key) return;
  try {
    const scoped = jobs
      .filter((j) => !j.ownerUserId || j.ownerUserId === userId)
      .slice(0, MAX_CACHED_JOBS);
    window.localStorage.setItem(key, JSON.stringify(scoped));
  } catch {
    // Non-fatal quota error: retry storing lighter snapshots without duplicate currentDraft
    try {
      const compact = jobs
        .filter((j) => !j.ownerUserId || j.ownerUserId === userId)
        .slice(0, 30)
        .map((j) => ({
          ...j,
          request: {
            ...j.request,
            currentDraft: j.result
              ? {
                  title: j.request.currentDraft?.title,
                  targetKind: j.request.currentDraft?.targetKind,
                  suggestedCategorySlug: j.request.currentDraft?.suggestedCategorySlug,
                }
              : j.request.currentDraft,
          },
        }));
      window.localStorage.setItem(key, JSON.stringify(compact));
    } catch {
      // ignore
    }
  }
}

function mergeJobLists(
  primary: AiEditorJobRecord[],
  secondary: AiEditorJobRecord[]
): AiEditorJobRecord[] {
  const byId = new Map<string, AiEditorJobRecord>();
  for (const job of [...secondary, ...primary]) {
    if (!job?.id) continue;
    const existing = byId.get(job.id);
    if (!existing || (job.updatedAt || '') >= (existing.updatedAt || '')) {
      byId.set(job.id, job);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, MAX_CACHED_JOBS);
}

function isJobActiveStatus(job: AiEditorJobRecord | null | undefined): boolean {
  if (!job || job.cancelled) return false;
  return (
    job.status === 'pending' ||
    job.status === 'processing' ||
    job.status === 'switching_provider' ||
    job.status === 'generated' ||
    job.status === 'saving'
  );
}

function jobStatusBadge(status: AiEditorJobStatus): { label: string; cls: string } {
  switch (status) {
    case 'pending':
      return { label: 'في الانتظار', cls: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' };
    case 'processing':
      return { label: 'قيد الإعداد', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' };
    case 'switching_provider':
      return { label: 'تبديل تلقائي', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-200' };
    case 'generated':
      return { label: 'اكتمل التوليد — غير محفوظ بعد', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-200' };
    case 'saving':
      return { label: 'جارٍ الحفظ في المسودات', cls: 'bg-accent-soft text-accent' };
    case 'saved':
      return { label: 'محفوظة كمسودة مؤكدة', cls: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' };
    case 'recoverable_error':
      return { label: 'تعذّر الحفظ — النص محفوظ', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-200' };
    case 'failed':
    default:
      return { label: 'فشلت المهمة', cls: 'bg-rose-500/12 text-rose-700 dark:text-rose-300' };
  }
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
  const [length, setLength] = useState<'short' | 'medium' | 'long' | 'research_10k' | 'research_15k'>('medium');
  const [customWords, setCustomWords] = useState<string>('');
  const [preferredCategorySlug, setPreferredCategorySlug] = useState('');
  const [toneNote, setToneNote] = useState('');

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cancellingJob, setCancellingJob] = useState(false);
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

  const [activeJob, setActiveJob] = useState<AiEditorJobRecord | null>(null);
  const [recentJobs, setRecentJobs] = useState<AiEditorJobRecord[]>([]);
  const [showRecentJobs, setShowRecentJobs] = useState(true);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'saved' | 'unsaved' | 'active' | 'failed'>('all');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyStorageWarning, setHistoryStorageWarning] = useState<string | null>(null);
  const [retryingSaveOnly, setRetryingSaveOnly] = useState(false);

  // Version history / Undo & explicit overwrite confirmation
  const [versionHistory, setVersionHistory] = useState<DraftVersionSnapshot[]>([]);
  const [showVersions, setShowVersions] = useState(false);
  const [pendingOverwriteMode, setPendingOverwriteMode] = useState<null | 'save' | 'open'>(null);
  const [replaceImageTargetIdx, setReplaceImageTargetIdx] = useState<number | null>(null);

  const savingRef = useRef(false);
  const submittingRef = useRef(false);
  const activeJobIdRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const loopRunIdRef = useRef(0);
  const handledSavedJobIdsRef = useRef<Set<string>>(new Set());
  const draftRef = useRef<SmartEditorGeneratedDraft | null>(null);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const pushVersionSnapshot = useCallback((snapshotDraft: SmartEditorGeneratedDraft | null, label: string) => {
    if (!snapshotDraft) return;
    const entry: DraftVersionSnapshot = {
      id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      createdAt: new Date().toISOString(),
      draft: JSON.parse(JSON.stringify(snapshotDraft)) as SmartEditorGeneratedDraft,
    };
    setVersionHistory((prev) => [entry, ...prev].slice(0, MAX_VERSION_SNAPSHOTS));
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loopRunIdRef.current += 1;
    };
  }, []);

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

  // Persist non-secret recovery state scoped by user ID (NEVER keys or tokens), debounced to keep typing responsive
  useEffect(() => {
    if (role !== 'founder' || !user?.id) return;
    if (!prompt.trim() && !draft && !activeJobIdRef.current) {
      return;
    }
    const uid = user.id;
    const timer = window.setTimeout(() => {
      writeLocalRecovery(uid, {
        activeJobId: activeJobIdRef.current,
        taskType,
        prompt,
        length,
        preferredCategorySlug,
        toneNote,
        draft: savedDraftArticle ? null : draft,
        versionHistory: versionHistory.slice(0, MAX_VERSION_SNAPSHOTS),
        updatedAt: new Date().toISOString(),
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [role, user?.id, taskType, prompt, length, preferredCategorySlug, toneNote, draft, savedDraftArticle, versionHistory]);

  const hydrateAndNotifySavedDraft = useCallback(
    async (job: AiEditorJobRecord, opts?: { silent?: boolean; force?: boolean }) => {
      const savedMeta = job.savedDraft;
      if (!savedMeta?.id) return;
      if (!opts?.silent && !opts?.force && handledSavedJobIdsRef.current.has(job.id)) return;
      handledSavedJobIdsRef.current.add(job.id);

      rememberSmartEditorArticleId(savedMeta.id);

      let hydrated: Article | null = null;
      let readError = false;
      if (supabase) {
        try {
          const { data, error: sbErr } = await supabase
            .from('articles')
            .select('*')
            .eq('id', savedMeta.id)
            .single();
          if (sbErr || !data) {
            readError = true;
            hydrated = null;
          } else {
            hydrated = data as Article;
          }
        } catch {
          readError = true;
          hydrated = null;
        }
      } else {
        readError = true;
      }

      if (!mountedRef.current) return;

      if (!hydrated) {
        // Honest feedback: do NOT fabricate fake DB rows or claim complete readback when unavailable
        setSaveError(
          readError
            ? `أكّد الخادم حفظ المسودة برقم (${savedMeta.id.slice(0, 8)})، لكن تعذّر قراءة تفاصيلها الآن من المتصفح. يمكنك فتح قائمة المسودات للتحقق منها.`
            : null
        );
        return;
      }

      setSavedDraftArticle(hydrated);
      setSaveError(null);
      setError(null);
      activeJobIdRef.current = null;
      if (!opts?.silent) {
        onDraftSaved(hydrated, false);
        toast(
          savedMeta.updatedExisting
            ? `تم تحديث المسودة «${hydrated.title}» والتحقق من حفظها كمسودة مخفية.`
            : hydrated.kind === 'poem'
            ? 'تم حفظ القصيدة والتحقق منها في «المسودات ← القصائد» (مخفية عن القرّاء).'
            : 'تم حفظ المسودة والتحقق منها في «المسودات ← المقالات» (مخفية عن القرّاء).',
          'success'
        );
      }
    },
    [onDraftSaved, toast]
  );

  const applyJobState = useCallback(
    async (job: AiEditorJobRecord) => {
      if (!mountedRef.current) return;
      setActiveJob(job);
      if (job.storageWarning) {
        setHistoryStorageWarning(job.storageWarning);
      }
      setRecentJobs((prev) => {
        const merged = mergeJobLists([job], prev);
        writeCachedJobs(user?.id, merged);
        return merged;
      });

      if (job.result) {
        setDraft(job.result);
      }

      if (job.status === 'saved' && job.savedDraft?.id) {
        activeJobIdRef.current = null;
        setGenerating(false);
        await hydrateAndNotifySavedDraft(job);
      } else if (job.status === 'recoverable_error') {
        activeJobIdRef.current = null;
        setGenerating(false);
        setSaveError(
          job.lastError ||
            'اكتمل توليد النص والاحتفاظ به، لكن تعذّر حفظه في المسودات حالياً. يمكنك إعادة محاولة الحفظ دون إعادة التوليد.'
        );
      } else if (job.status === 'failed') {
        activeJobIdRef.current = null;
        setGenerating(false);
        if (!job.cancelled) {
          setError(job.lastError || 'تعذّر إتمام إعداد المادة حالياً. يمكنك إعادة المحاولة.');
        }
      }
    },
    [hydrateAndNotifySavedDraft, user?.id]
  );

  const monitorJobLoop = useCallback(
    async (jobId: string, serverDriven: boolean) => {
      const myRunId = ++loopRunIdRef.current;
      activeJobIdRef.current = jobId;
      setGenerating(true);
      setError(null);
      setSaveError(null);

      let usePollingOnly = serverDriven;
      let transientErrors = 0;

      for (let i = 0; i < 90; i++) {
        if (!mountedRef.current || loopRunIdRef.current !== myRunId) return;
        try {
          if (usePollingOnly) {
            await new Promise((r) => window.setTimeout(r, i === 0 ? 1000 : 1800));
            if (!mountedRef.current || loopRunIdRef.current !== myRunId) return;
            const polled = await getSmartEditorJob(jobId);
            transientErrors = 0;
            await applyJobState(polled.job);
            if (!isJobActiveStatus(polled.job)) return;
          } else {
            const stepped = await stepSmartEditorJob(jobId);
            transientErrors = 0;
            await applyJobState(stepped.job);
            if (!isJobActiveStatus(stepped.job)) return;
            if (stepped.leaseActive) {
              // Another worker/tab holds the lease — poll calmly without duplicating calls
              await new Promise((r) => window.setTimeout(r, 2000));
            } else if (!stepped.shouldContinue) {
              return;
            }
          }
        } catch {
          transientErrors++;
          // On transient network drop during /step, switch calmly to polling so we recover without erroring prematurely
          usePollingOnly = true;
          if (transientErrors >= 8) {
            if (mountedRef.current && loopRunIdRef.current === myRunId) {
              setGenerating(false);
              setError(
                'انقطع الاتصال مؤقتاً أثناء متابعة الطلب. طلبك محفوظ على الخادم — اضغط «متابعة المهمة» للتحقق من حالتها أو استكمالها.'
              );
            }
            return;
          }
          await new Promise((r) => window.setTimeout(r, 2000));
        }
      }
      if (mountedRef.current && loopRunIdRef.current === myRunId) {
        setGenerating(false);
        setError('لا تزال المهمة قيد المعالجة في الخادم. يمكنك متابعة حالتها من سجل المهام.');
      }
    },
    [applyJobState]
  );

  const refreshHistoryFromServer = useCallback(async () => {
    if (role !== 'founder' || !user?.id) return;
    setHistoryLoading(true);
    try {
      const cached = readCachedJobs(user.id);
      if (cached.length > 0) {
        setRecentJobs((prev) => mergeJobLists(prev, cached));
      }
      const list = await listSmartEditorJobs();
      if (!mountedRef.current) return;
      const merged = mergeJobLists(list.jobs, cached);
      setRecentJobs(merged);
      writeCachedJobs(user.id, merged);
      setHistoryStorageWarning(
        list.persistent
          ? null
          : list.storageWarning ||
            'تخزين السجل على الخادم غير متاح حالياً؛ تم دمج النسخة المحلية المحفوظة لهذا الحساب لمنع فقدان الأعمال.'
      );
      return list;
    } catch (err) {
      if (mountedRef.current) {
        const cached = readCachedJobs(user.id);
        if (cached.length > 0) {
          setRecentJobs((prev) => mergeJobLists(prev, cached));
        }
        setHistoryStorageWarning(
          err instanceof Error
            ? `تعذّر تحديث السجل من الخادم (${err.message}). عُرضت النسخة المحفوظة محلياً لهذا الحساب.`
            : 'تعذّر تحديث السجل من الخادم. عُرضت النسخة المحفوظة محلياً لهذا الحساب.'
        );
      }
      return null;
    } finally {
      if (mountedRef.current) setHistoryLoading(false);
    }
  }, [role, user?.id]);

  // Restore draft backup, cached history & resume any active/recoverable server job on mount/login
  useEffect(() => {
    if (role !== 'founder' || !user?.id) return;
    let cancelled = false;
    (async () => {
      const backup = readLocalRecovery(user.id);
      if (backup && !cancelled) {
        if (backup.taskType) setTaskType(backup.taskType);
        if (typeof backup.prompt === 'string' && backup.prompt) setPrompt(backup.prompt);
        if (backup.length) setLength(backup.length);
        if (typeof backup.preferredCategorySlug === 'string') {
          setPreferredCategorySlug(backup.preferredCategorySlug);
        }
        if (typeof backup.toneNote === 'string') setToneNote(backup.toneNote);
        if (backup.draft) setDraft(backup.draft);
        if (Array.isArray(backup.versionHistory) && backup.versionHistory.length > 0) {
          setVersionHistory(backup.versionHistory.slice(0, MAX_VERSION_SNAPSHOTS));
        }
      }

      const list = await refreshHistoryFromServer();
      if (cancelled || !list) return;

      const candidate = list.activeJob;
      if (candidate) {
        if (candidate.request?.prompt) setPrompt(candidate.request.prompt);
        if (candidate.request?.taskType) setTaskType(candidate.request.taskType);
        if (candidate.request?.length) setLength(candidate.request.length);
        await applyJobState(candidate);
        if (isJobActiveStatus(candidate)) {
          void monitorJobLoop(candidate.id, list.serverDrivenExecution);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, user?.id]);

  const filteredJobs = useMemo(() => {
    return recentJobs.filter((job) => {
      if (historyFilter === 'saved') return Boolean(job.savedDraft?.id) || job.status === 'saved';
      if (historyFilter === 'unsaved') return Boolean(job.result) && !job.savedDraft?.id;
      if (historyFilter === 'active') return isJobActiveStatus(job);
      if (historyFilter === 'failed') return job.status === 'failed' || job.status === 'recoverable_error';
      return true;
    });
  }, [recentJobs, historyFilter]);

  const handleOpenJobFromHistory = async (job: AiEditorJobRecord) => {
    if (draftRef.current && (!activeJob || activeJob.id !== job.id)) {
      pushVersionSnapshot(
        draftRef.current,
        `قبل فتح سجل: ${(draftRef.current.title || 'مسودة').slice(0, 32)}`
      );
    }
    setActiveJob(job);
    setError(null);
    setSaveError(null);
    if (job.request?.taskType && job.request.taskType !== 'revision') {
      setTaskType(job.request.taskType);
    }
    if (job.request?.prompt) setPrompt(job.request.prompt);
    if (job.request?.length) setLength(job.request.length);
    if (job.request?.categorySlug) setPreferredCategorySlug(job.request.categorySlug);
    if (job.request?.toneNote) setToneNote(job.request.toneNote);
    if (job.request?.authorId) setSelectedAuthorId(job.request.authorId);

    if (job.result) {
      setDraft(job.result);
    }
    if (job.savedDraft?.id) {
      await hydrateAndNotifySavedDraft(job, { silent: true });
    } else {
      setSavedDraftArticle(null);
    }
    if (job.status === 'recoverable_error') {
      setSaveError(
        job.lastError ||
          'اكتمل توليد النص والاحتفاظ به، لكن تعذّر حفظه في المسودات. يمكنك إعادة محاولة الحفظ الآن.'
      );
    } else if (job.status === 'failed' && !job.cancelled) {
      setError(job.lastError || 'تعذّر إتمام هذه المهمة. يمكنك إعادة المحاولة.');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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
    loopRunIdRef.current += 1;
    activeJobIdRef.current = null;
    setGenerating(false);
    setHistory([]);
    setDraft(null);
    setActiveJob(null);
    setVersionHistory([]);
    setShowVersions(false);
    setPendingOverwriteMode(null);
    setReplaceImageTargetIdx(null);
    setRevisionPrompt('');
    setSavedDraftArticle(null);
    setError(null);
    setSaveError(null);
    setLastFailedMode(null);
    writeLocalRecovery(user?.id, null);
    toast('تم بدء جلسة تحرير جديدة (السجل السابق محفوظ بالكامل).', 'success');
  };

  const runGeneration = async (mode: 'new' | 'regenerate' | 'revision' = 'new') => {
    if (submittingRef.current || generating) return;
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

    // Save immutable snapshot before any revision/regeneration so Undo always restores cleanly
    if (draft && (mode === 'revision' || mode === 'regenerate')) {
      pushVersionSnapshot(
        draft,
        mode === 'revision'
          ? `قبل تعديل: ${activePrompt.slice(0, 40)}`
          : `قبل إعادة توليد: ${draft.title.slice(0, 36)}`
      );
    }

    submittingRef.current = true;
    setGenerating(true);
    setError(null);
    setSaveError(null);
    setLastFailedMode(null);
    setPendingOverwriteMode(null);
    // Preserve linked savedDraftArticle when revising/regenerating so we update the intended draft
    // instead of creating a duplicate article! Only clear it when starting a brand new piece.
    const preserveTargetId = mode === 'new' ? undefined : savedDraftArticle?.id;
    if (mode === 'new') {
      setSavedDraftArticle(null);
    }

    try {
      const effectiveTaskType: AiContentTaskType = mode === 'revision' ? 'revision' : taskType;
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

      const created = await createSmartEditorJob({
        idempotencyKey,
        taskType: effectiveTaskType,
        prompt: activePrompt,
        length,
        targetWords:
          customWords.trim() && Number(customWords) >= 300
            ? Math.min(15000, Math.round(Number(customWords)))
            : undefined,
        categorySlug: preferredCategorySlug || undefined,
        authorId: selectedAuthorId || undefined,
        toneNote: toneNote.trim() || undefined,
        previousTitle: mode === 'regenerate' ? draft?.title : undefined,
        targetArticleId: preserveTargetId,
        currentDraft: mode === 'revision' ? draft : undefined,
        history: history.slice(-10),
        includeArchive,
        categories: categories.map((c) => ({ slug: c.slug, name_ar: c.name_ar })),
      });

      if (mode === 'revision') setRevisionPrompt('');
      setHistory((prev) =>
        [
          ...prev,
          { role: 'user' as const, content: activePrompt },
        ].slice(-10)
      );
      await applyJobState(created.job);
      void monitorJobLoop(created.job.id, created.serverDrivenExecution);
    } catch (err) {
      const conflict = err as {
        activeJob?: AiEditorJobRecord;
        serverDrivenExecution?: boolean;
      };
      if (conflict?.activeJob && isJobActiveStatus(conflict.activeJob)) {
        toast('يوجد طلب قيد التنفيذ حالياً — جارٍ متابعته.', 'success');
        await applyJobState(conflict.activeJob);
        void monitorJobLoop(conflict.activeJob.id, conflict.serverDrivenExecution === true);
        return;
      }
      const msg = err instanceof Error ? err.message : 'تعذّر بدء المهمة التحريرية حالياً.';
      setError(msg);
      setLastFailedMode(mode);
      setGenerating(false);
      toast(msg, 'error');
    } finally {
      submittingRef.current = false;
    }
  };

  const handleRetrySaveOnly = async (targetJobId?: string) => {
    const id = targetJobId || activeJob?.id;
    if (!id || retryingSaveOnly) return;
    setRetryingSaveOnly(true);
    setSaveError(null);
    try {
      const res = await saveSmartEditorJobDraft(id);
      await applyJobState(res.job);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر حفظ المسودة حالياً.';
      setSaveError(msg);
      toast(msg, 'error');
    } finally {
      setRetryingSaveOnly(false);
    }
  };

  const handleResumeJob = async (job: AiEditorJobRecord) => {
    if (job.result && !job.savedDraft) {
      await handleRetrySaveOnly(job.id);
      return;
    }
    try {
      setError(null);
      setSaveError(null);
      if (job.status === 'failed' || job.cancelled) {
        const retried = await retrySmartEditorJob(job.id);
        await applyJobState(retried.job);
        if (isJobActiveStatus(retried.job)) {
          void monitorJobLoop(retried.job.id, retried.serverDrivenExecution);
        }
      } else {
        const refreshed = await getSmartEditorJob(job.id);
        await applyJobState(refreshed.job);
        if (isJobActiveStatus(refreshed.job)) {
          void monitorJobLoop(refreshed.job.id, refreshed.serverDrivenExecution);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر استئناف المهمة حالياً.';
      setError(msg);
      toast(msg, 'error');
    }
  };

  const handleCancelActiveJob = async () => {
    const id = activeJob?.id || activeJobIdRef.current;
    if (!id || cancellingJob) return;
    setCancellingJob(true);
    loopRunIdRef.current += 1;
    try {
      const res = await cancelSmartEditorJob(id);
      await applyJobState(res.job);
      toast(
        res.job.result
          ? 'تم إيقاف المتابعة مع الاحتفاظ بالنص المولّد للحفظ.'
          : 'تم إلغاء المهمة.',
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر إلغاء المهمة.', 'error');
    } finally {
      setCancellingJob(false);
      setGenerating(false);
    }
  };

  const handleSaveAsDraft = async (openInEditor = false, confirmedOverwrite = false) => {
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

    // Require explicit inline confirmation before overwriting an already-saved draft
    if (savedDraftArticle?.id && !confirmedOverwrite) {
      setPendingOverwriteMode(openInEditor ? 'open' : 'save');
      return;
    }
    setPendingOverwriteMode(null);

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
      if (activeJob) {
        const updatedJob: AiEditorJobRecord = {
          ...activeJob,
          status: 'saved',
          stage: 'done',
          statusMessage: 'تم حفظ المسودة والتحقق منها',
          updatedAt: new Date().toISOString(),
          savedDraft: {
            id: saved.id,
            slug: saved.slug,
            title: saved.title,
            kind: (saved.kind as SmartEditorGeneratedDraft['targetKind']) || draft.targetKind,
            status: 'draft',
            is_visible: false,
            savedAt: new Date().toISOString(),
            verifiedByReadback: true,
            updatedExisting: Boolean(savedDraftArticle?.id),
          },
        };
        setActiveJob(updatedJob);
        setRecentJobs((prev) => {
          const merged = mergeJobLists([updatedJob], prev);
          writeCachedJobs(user?.id, merged);
          return merged;
        });
      }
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
    if (draftRef.current) {
      pushVersionSnapshot(draftRef.current, `قبل حذف كتلة رقم ${index + 1}`);
    }
    setDraft((prev) =>
      prev ? { ...prev, blocks: prev.blocks.filter((_, i) => i !== index) } : prev
    );
    if (replaceImageTargetIdx === index) setReplaceImageTargetIdx(null);
  };

  const restoreVersion = (snapshot: DraftVersionSnapshot) => {
    if (draftRef.current) {
      pushVersionSnapshot(draftRef.current, `قبل التراجع إلى: ${snapshot.label.slice(0, 28)}`);
    }
    setDraft(JSON.parse(JSON.stringify(snapshot.draft)) as SmartEditorGeneratedDraft);
    setShowVersions(false);
    setPendingOverwriteMode(null);
    toast('تم استرجاع النسخة السابقة بنجاح دون حذف المسودة المحفوظة.', 'success');
  };

  const insertInlineImageBlock = (imageBlock: SmartEditorBlock) => {
    setDraft((prev) => {
      if (!prev) return prev;
      pushVersionSnapshot(prev, 'قبل إضافة صورة توضيحية');
      const next = [...prev.blocks];
      // Insert after intro/second block for balanced editorial pacing
      const pos = Math.min(next.length, next.length >= 2 ? 2 : next.length);
      next.splice(pos, 0, imageBlock);
      return { ...prev, blocks: next };
    });
  };

  const replaceInlineImageBlock = (blockIndex: number, imageBlock: SmartEditorBlock) => {
    setDraft((prev) => {
      if (!prev || !prev.blocks[blockIndex]) return prev;
      pushVersionSnapshot(prev, `قبل استبدال صورة رقم ${blockIndex + 1}`);
      const next = [...prev.blocks];
      next[blockIndex] = imageBlock;
      return { ...prev, blocks: next };
    });
  };

  const updateImageBlockMeta = (
    blockIndex: number,
    patch: { alt?: string; caption?: string; url?: string }
  ) => {
    setDraft((prev) => {
      if (!prev || !prev.blocks[blockIndex]) return prev;
      const next = [...prev.blocks];
      next[blockIndex] = { ...next[blockIndex], ...patch };
      return { ...prev, blocks: next };
    });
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
              <Edit3 className="w-5 h-5 text-accent" />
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
            <span className="text-xs font-medium text-ink-secondary">الطول المستهدف</span>
            <select
              value={length}
              onChange={(e) =>
                setLength(
                  e.target.value as 'short' | 'medium' | 'long' | 'research_10k' | 'research_15k'
                )
              }
              className="w-full min-h-[42px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            >
              <option value="short">مختصرة ومكثفة (~600 كلمة)</option>
              <option value="medium">متوسطة متوازنة (~1,100 كلمة)</option>
              <option value="long">مطوّلة ومعمّقة (~2,200 كلمة)</option>
              <option value="research_10k">دراسة بحثية شاملة (10,000 كلمة)</option>
              <option value="research_15k">بحث موسوعي مطوّل (15,000 كلمة)</option>
            </select>
            <input
              type="number"
              min={300}
              max={15000}
              step={100}
              value={customWords}
              onChange={(e) => setCustomWords(e.target.value)}
              placeholder="أو عدد كلمات مخصص (300 - 15000)"
              className="w-full min-h-[36px] mt-1.5 px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:border-accent"
            />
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
          <div className="flex flex-wrap items-center gap-2">
            {generating && (
              <button
                type="button"
                disabled={cancellingJob}
                onClick={() => void handleCancelActiveJob()}
                className="ios-tap min-h-[44px] px-4 rounded-xl admin-glass-subtle-btn text-xs font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Square className="w-3.5 h-3.5" />
                <span>إلغاء</span>
              </button>
            )}
            <button
              type="button"
              disabled={generating}
              onClick={() => void runGeneration('new')}
              className="ios-tap min-h-[44px] px-6 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Edit3 className="w-4 h-4" />
              )}
              <span>
                {generating
                  ? activeJob?.statusMessage || 'جارٍ إعداد المحتوى...'
                  : 'إنشاء المحتوى'}
              </span>
            </button>
          </div>
        </div>

        {/* Live calm Arabic stage tracker (zero fake percentages) */}
        {generating && activeJob && (
          <div className="p-4 rounded-2xl bg-sky-500/8 border border-sky-500/20 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
                <span>{activeJob.statusMessage || 'جارٍ إعداد المادة التحريرية...'}</span>
              </div>
              <span className="text-[11px] text-ink-muted tabular-nums">
                {elapsedSec} ثانية
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-secondary">
              {[
                { key: 'queued', label: 'استلام الطلب' },
                ...(activeJob.useChunkedGeneration
                  ? [{ key: 'outline', label: 'بناء الهيكل' }]
                  : []),
                { key: 'draft', label: 'إعداد المادة' },
                { key: 'saving', label: 'حفظ المسودة' },
              ].map((s, idx, arr) => {
                const order = arr.map((x) => x.key);
                const curIdx = order.indexOf(activeJob.stage);
                const sIdx = idx;
                const isDone = curIdx > sIdx || activeJob.status === 'saved';
                const isNow = curIdx === sIdx && activeJob.status !== 'saved';
                return (
                  <span
                    key={s.key}
                    className={`px-2.5 py-1 rounded-lg font-medium ${
                      isDone
                        ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                        : isNow
                        ? 'bg-accent text-white'
                        : 'bg-surface/70 text-ink-muted'
                    }`}
                  >
                    {s.label}
                  </span>
                );
              })}
              {activeJob.failoverUsed && (
                <span className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-200 font-medium">
                  تم الانتقال إلى مزود احتياطي
                </span>
              )}
            </div>
            <p className="text-[11px] text-ink-muted">
              تُحفظ مراحل هذه المهمة تلقائياً على الخادم؛ حتى لو حدّثت الصفحة أو انقطع الاتصال مؤقتاً فلن يضيع النص.
            </p>
          </div>
        )}
      </section>

      {/* Visible, persistent history of previous & recoverable Smart Editor jobs */}
      {(recentJobs.length > 0 || historyStorageWarning) && (
        <section className="admin-glass-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowRecentJobs((v) => !v)}
              className="flex items-center gap-2 text-right cursor-pointer"
            >
              <Clock className="w-4 h-4 text-accent shrink-0" />
              <span className="text-xs font-bold text-ink">
                سجل مهام المحرر الذكي والاستعادة ({recentJobs.length})
              </span>
              {showRecentJobs ? (
                <ChevronUp className="w-4 h-4 text-ink-muted" />
              ) : (
                <ChevronDown className="w-4 h-4 text-ink-muted" />
              )}
            </button>
            <button
              type="button"
              disabled={historyLoading}
              onClick={() => void refreshHistoryFromServer()}
              className="px-2.5 py-1 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${historyLoading ? 'animate-spin' : ''}`} />
              <span>تحديث السجل</span>
            </button>
          </div>

          {historyStorageWarning && (
            <div className="p-2.5 rounded-xl bg-amber-500/12 border border-amber-500/25 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{historyStorageWarning}</span>
            </div>
          )}

          {showRecentJobs && (
            <div className="space-y-3 pt-1">
              {recentJobs.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {([
                    { id: 'all', label: `الكل (${recentJobs.length})` },
                    {
                      id: 'saved',
                      label: `محفوظة (${recentJobs.filter((j) => Boolean(j.savedDraft?.id) || j.status === 'saved').length})`,
                    },
                    {
                      id: 'unsaved',
                      label: `غير محفوظة (${recentJobs.filter((j) => Boolean(j.result) && !j.savedDraft?.id).length})`,
                    },
                    {
                      id: 'active',
                      label: `قيد التنفيذ (${recentJobs.filter((j) => isJobActiveStatus(j)).length})`,
                    },
                    {
                      id: 'failed',
                      label: `متوقفة (${recentJobs.filter((j) => j.status === 'failed' || j.status === 'recoverable_error').length})`,
                    },
                  ] as const).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setHistoryFilter(f.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        historyFilter === f.id
                          ? 'bg-accent text-white'
                          : 'bg-surface/75 hairline text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              {filteredJobs.length === 0 ? (
                <p className="text-[11px] text-ink-muted py-2">
                  لا توجد مهام مطابقة لهذا التصنيف حالياً.
                </p>
              ) : (
                <div className="space-y-2 max-h-[380px] overflow-y-auto pl-1">
                  {filteredJobs.map((job) => {
                    const badge = jobStatusBadge(job.status);
                    const labelTitle =
                      job.result?.title ||
                      job.savedDraft?.title ||
                      job.request.prompt.slice(0, 72);
                    const isCurrent = activeJob?.id === job.id;
                    return (
                      <div
                        key={job.id}
                        className={`p-3 rounded-xl flex flex-wrap items-center justify-between gap-2 transition-colors ${
                          isCurrent
                            ? 'bg-accent-soft/45 border border-accent/35'
                            : 'bg-surface/70 hairline'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${badge.cls}`}>
                              {badge.label}
                            </span>
                            {job.request.targetArticleId && (
                              <span className="px-1.5 py-0.5 rounded-md bg-sky-500/12 text-sky-700 dark:text-sky-300 text-[10px] font-semibold">
                                تعديل مسودة
                              </span>
                            )}
                            <span className="text-xs font-semibold text-ink truncate">
                              {labelTitle}
                            </span>
                          </div>
                          <p className="text-[11px] text-ink-muted truncate">
                            {job.statusMessage}
                            {job.updatedAt ? ` · ${new Date(job.updatedAt).toLocaleString('ar-IQ', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
                            {job.failoverUsed ? ' · استخدمت مزوداً احتياطياً' : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleOpenJobFromHistory(job)}
                            className="px-2.5 py-1 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold cursor-pointer"
                          >
                            {isCurrent ? 'مفتوحة' : 'فتح'}
                          </button>
                          {job.result && !job.savedDraft && (
                            <button
                              type="button"
                              disabled={retryingSaveOnly}
                              onClick={() => void handleRetrySaveOnly(job.id)}
                              className="px-2.5 py-1 rounded-lg bg-accent text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              حفظ كمسودة
                            </button>
                          )}
                          {!job.result && (isJobActiveStatus(job) || job.status === 'failed') && (
                            <button
                              type="button"
                              disabled={generating && activeJob?.id === job.id}
                              onClick={() => void handleResumeJob(job)}
                              className="px-2.5 py-1 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {job.status === 'failed' ? 'إعادة المحاولة' : 'متابعة'}
                            </button>
                          )}
                          {job.savedDraft?.id && (
                            <button
                              type="button"
                              onClick={() => void hydrateAndNotifySavedDraft(job, { force: true })}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold cursor-pointer"
                            >
                              عرض المسودة
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-start justify-between gap-3 leading-relaxed">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeJob && !activeJob.savedDraft && !activeJob.result && (
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleResumeJob(activeJob)}
                className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                متابعة المهمة
              </button>
            )}
            <button
              type="button"
              disabled={generating}
              onClick={() => void runGeneration(lastFailedMode ?? 'new')}
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              إعادة المحاولة
            </button>
          </div>
        </div>
      )}

      {saveError && (
        <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 font-medium min-w-0 flex-1">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold">تم إعداد النص بالكامل والاحتفاظ به — تعذّر حفظ المسودة مؤقتاً</p>
              <p>{saveError}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeJob?.result && !activeJob.savedDraft && (
              <button
                type="button"
                disabled={retryingSaveOnly}
                onClick={() => void handleRetrySaveOnly(activeJob.id)}
                className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {retryingSaveOnly ? 'جارٍ الحفظ...' : 'إعادة محاولة الحفظ (دون إعادة التوليد)'}
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveAsDraft(false)}
              className="px-3 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              حفظ يدوي كمسودة
            </button>
          </div>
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
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-sky-500/12 text-sky-700 dark:text-sky-300">
                  التوليد: مكتمل
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                    savedDraftArticle
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                      : saveError
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {savedDraftArticle
                    ? 'الحفظ: مؤكّد في المسودات'
                    : saveError
                    ? 'الحفظ: تعذّر (النص محفوظ على الشاشة)'
                    : 'الحفظ: غير محفوظة بعد'}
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

              {versionHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => restoreVersion(versionHistory[0])}
                  className="ios-tap min-h-[38px] px-3 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  title="التراجع عن آخر تعديل واستعادة النسخة السابقة"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>تراجع</span>
                </button>
              )}

              {versionHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowVersions((v) => !v)}
                  className="ios-tap min-h-[38px] px-3 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>النسخ ({versionHistory.length})</span>
                </button>
              )}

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
                <span>
                  {saving
                    ? 'جارٍ الحفظ...'
                    : savedDraftArticle
                    ? 'تحديث المسودة'
                    : 'حفظ كمسودة'}
                </span>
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

          {/* Explicit overwrite confirmation banner */}
          {pendingOverwriteMode && savedDraftArticle && (
            <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed space-y-0.5">
                <p className="font-bold">تأكيد تحديث المسودة المحفوظة</p>
                <p>
                  سيؤدي هذا الإجراء إلى استبدال محتوى المسودة المحفوظة «{savedDraftArticle.title}» بالنسخة المعروضة حالياً (تبقى بحالة مسودة مخفية ولا تُنشر تلقائياً).
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPendingOverwriteMode(null)}
                  className="px-3 py-1.5 rounded-lg admin-glass-subtle-btn text-xs font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAsDraft(pendingOverwriteMode === 'open', true)}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  تأكيد تحديث المسودة المحفوظة
                </button>
              </div>
            </div>
          )}

          {/* Version History Drawer */}
          {showVersions && versionHistory.length > 0 && (
            <div className="p-4 rounded-2xl bg-surface/75 hairline space-y-2.5">
              <h3 className="text-xs font-bold text-ink flex items-center gap-1.5">
                <History className="w-4 h-4 text-accent" />
                <span>سجل النسخ السابقة (للاسترجاع الفوري دون فقدان العمل)</span>
              </h3>
              <div className="space-y-1.5">
                {versionHistory.map((snap) => (
                  <div
                    key={snap.id}
                    className="p-2.5 rounded-xl bg-surface hairline flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-ink truncate">{snap.label}</p>
                      <p className="text-[11px] text-ink-muted truncate">
                        {snap.draft.title} · {new Date(snap.createdAt).toLocaleTimeString('ar-IQ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => restoreVersion(snap)}
                      className="px-3 py-1 rounded-lg bg-accent-soft text-accent text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      استرجاع هذه النسخة
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Topic Lock & Internal Quality Review Gate */}
          {(draft.revisionMeta || draft.qualityReview) && (
            <div className="p-4 rounded-2xl bg-surface/70 hairline space-y-3">
              {draft.revisionMeta && (
                <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20 text-xs text-sky-900 dark:text-sky-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>تعديل موضعي محمي:</strong> {draft.revisionMeta.note}
                  </span>
                  <span className="text-[11px] font-semibold">
                    {draft.revisionMeta.modifiedBlocksCount} معدّل · {draft.revisionMeta.preservedBlocksCount} ثابت حرفياً
                    {draft.revisionMeta.titlePreserved ? ' · العنوان مقفول' : ''}
                  </span>
                </div>
              )}

              {draft.qualityReview && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-ink flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>مراجعة الجودة قبل الاعتماد</span>
                    </h3>
                    <span className="text-[11px] text-ink-muted">{draft.qualityReview.summary}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {[
                      { ok: draft.qualityReview.topicAligned, label: 'الالتزام بالموضوع' },
                      { ok: draft.qualityReview.noSideTopics, label: 'دون تشتت جانبي' },
                      { ok: draft.qualityReview.noFabricatedClaims, label: 'سلامة المراجع' },
                      { ok: draft.qualityReview.noRepetition, label: 'دون تكرار' },
                      { ok: draft.qualityReview.introConclusionLinked, label: 'ترابط المقدمة والخاتمة' },
                      { ok: draft.qualityReview.languageChecked, label: 'سلامة اللغة' },
                      { ok: draft.qualityReview.imagesRelevant, label: 'سلامة الصور' },
                    ].map((chk) => (
                      <span
                        key={chk.label}
                        className={`px-2 py-0.5 rounded-md font-medium ${
                          chk.ok
                            ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        {chk.ok ? '✓' : '!'} {chk.label}
                      </span>
                    ))}
                  </div>
                  {draft.qualityReview.issuesFound.length > 0 && (
                    <ul className="text-[11px] text-amber-900 dark:text-amber-200 list-disc pr-5 space-y-1">
                      {draft.qualityReview.issuesFound.map((iss, i) => (
                        <li key={i}>{iss}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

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
                'اجعل المقدمة أقوى فقط دون تغيير بقية المقال',
                'اختصر الفقرة الثانية فقط',
                'احذف الفقرة الثالثة فقط',
                'وسّع الفكرة في الفقرة الثانية دون تغيير العنوان',
                'أعد الصياغة بأسلوب صحفي احترافي مع بقاء الموضوع نفسه',
                'حوّل الأسلوب إلى أكاديمي رصين موثّق',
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

              {/* Separate Editorial Cover Studio + Inline Topic-Matched Image Search */}
              <SmartEditorMediaStudio
                draft={draft}
                actorId={user?.id}
                categoryName={
                  categoryBySlug.get(draft.suggestedCategorySlug)?.name_ar ??
                  draft.suggestedCategoryName
                }
                onUpdateCover={(patch) => setDraft({ ...draft, ...patch })}
                onInsertInlineImage={insertInlineImageBlock}
                onReplaceInlineImage={replaceInlineImageBlock}
                replaceTargetIndex={replaceImageTargetIdx}
                onClearReplaceTarget={() => setReplaceImageTargetIdx(null)}
              />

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
                          <span className="text-[11px] font-semibold text-accent inline-flex items-center gap-1">
                            {blk.block_type === 'image' && <ImageIcon className="w-3.5 h-3.5" />}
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
                              : blk.block_type === 'image'
                              ? 'صورة توضيحية'
                              : blk.block_type === 'divider'
                              ? 'فاصل'
                              : 'فقرة'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {blk.block_type === 'image' && (
                              <button
                                type="button"
                                onClick={() => setReplaceImageTargetIdx(idx)}
                                className="px-2 py-0.5 rounded-md bg-accent-soft text-accent text-[10px] font-semibold cursor-pointer"
                              >
                                استبدال بصورة أخرى للموضوع
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => removeBlock(idx)}
                              aria-label="حذف الكتلة"
                              className="p-1 text-rose-600 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {blk.block_type === 'image' ? (
                          <div className="space-y-2.5">
                            {blk.url && (
                              <img
                                src={blk.url}
                                alt={blk.alt || draft.title}
                                className="w-full max-w-md aspect-[16/10] object-cover rounded-xl hairline"
                              />
                            )}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                dir="ltr"
                                value={blk.url ?? ''}
                                onChange={(e) => updateImageBlockMeta(idx, { url: e.target.value })}
                                placeholder="رابط الصورة https://..."
                                className="min-h-[34px] px-2.5 rounded-lg bg-surface hairline text-[11px] font-mono text-ink outline-none focus:border-accent"
                              />
                              <input
                                type="text"
                                value={blk.caption ?? ''}
                                onChange={(e) => updateImageBlockMeta(idx, { caption: e.target.value })}
                                placeholder="وصف / تعليق الصورة..."
                                className="min-h-[34px] px-2.5 rounded-lg bg-surface hairline text-xs text-ink outline-none focus:border-accent"
                              />
                            </div>
                          </div>
                        ) : blk.block_type === 'list' ? (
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
