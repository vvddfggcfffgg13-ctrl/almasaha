import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Feather,
  GitCompare,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  UserRound,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import type { FieldDiffItem } from '../../lib/encyclopediaConfig';
import type { FigureRecord } from '../../lib/figuresConfig';
import { findVerifiedPoetMatch, verifyPoemAttribution } from '../../lib/poemVerification';
import { resolvePoemPoetName } from '../../lib/poetryConfig';
import type { PoetRecord } from '../../lib/poetsConfig';
import { computeFigureCompleteness, computePoetCompleteness } from '../../lib/profileCompleteness';
import { fetchAdminArticles } from '../../services/adminService';
import {
  enrichFigureApi,
  enrichPoetApi,
  fetchStaffFigures,
  importPortraitCandidate,
  searchAutoPortraits,
  updateStaffFigure,
} from '../../services/encyclopediaService';
import { fetchStaffPoets, relinkPoemsToPoets, updatePoet } from '../../services/poetsService';
import type { Article } from '../../types/database';
import { FieldDiffModal } from './FieldDiffModal';
import {
  AdminAvatar,
  AdminButton,
  AdminCompletenessBar,
  AdminModal,
  AdminNotice,
  AdminSegmentedControl,
  AdminStatCard,
  AdminStatusLabel,
  AdminSurface,
  articleStatusTone,
} from './ui/AdminUI';

type ScopeMode = 'poets' | 'figures' | 'poems' | 'works' | 'portraits' | 'all';
type EnrichModeOption = 'missing_only' | 'works' | 'poems' | 'full' | 'bio';
type RunItemState = 'pending' | 'running' | 'completed' | 'unchanged' | 'needs_review' | 'failed';

interface NormalizedItem {
  key: string; // e.g. "poet:<id>", "figure:<id>", "poem:<id>"
  id: string;
  entityKind: 'poet' | 'figure' | 'poem';
  name: string;
  subtitle: string;
  avatarUrl?: string | null;
  status: string;
  score: number;
  missingFields: string[];
  englishName?: string;
}

interface PendingRunPlan {
  label: string;
  targetKeys: string[];
  mode: EnrichModeOption;
  actionKind: 'enrich' | 'reverify' | 'portraits' | 'works' | 'relink_poems';
}

const STORAGE_KEY = 'almasaha_batch_enrichment_v2';
const LOCK_KEY = 'almasaha_batch_active_lock';

interface PersistedBatchState {
  scope: ScopeMode;
  mode: EnrichModeOption;
  actionKind: PendingRunPlan['actionKind'];
  selectedKeys: string[];
  statuses: Record<string, RunItemState>;
  errors: Record<string, string>;
  notes: Record<string, string>;
  updatedCount: number;
  unchangedCount: number;
  needsReviewCount: number;
}

/**
 * Unified Old & New Files Bulk Update, Missing-Info Completion, Verification & Resume Center.
 *
 * Strictly enforces:
 * - Zero DB schema/table/column/migration/RLS changes.
 * - Non-destructive merges + side-by-side conflict review modal (`FieldDiffModal`).
 * - Concurrency lock to prevent conflicting runs on the same record.
 * - Resumable progress persisted in localStorage.
 * - ZERO automatic publishing.
 */
export function BatchEnrichmentPanel({ defaultDomain = 'poets' }: { defaultDomain?: 'poets' | 'figures' }) {
  const { toast } = useToast();
  const [scope, setScope] = useState<ScopeMode>(defaultDomain);
  const [mode, setMode] = useState<EnrichModeOption>('missing_only');
  const [search, setSearch] = useState('');
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);

  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [poems, setPoems] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [itemStates, setItemStates] = useState<Record<string, RunItemState>>({});
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [itemDiffs, setItemDiffs] = useState<Record<string, FieldDiffItem[]>>({});
  const [diffTarget, setDiffTarget] = useState<NormalizedItem | null>(null);

  const [updatedCount, setUpdatedCount] = useState(0);
  const [unchangedCount, setUnchangedCount] = useState(0);
  const [needsReviewCount, setNeedsReviewCount] = useState(0);

  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [currentName, setCurrentName] = useState<string | null>(null);
  const [savedProgressFound, setSavedProgressFound] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<PendingRunPlan | null>(null);
  const [activeActionKind, setActiveActionKind] = useState<PendingRunPlan['actionKind']>('enrich');

  const pauseRef = useRef(false);
  const stopRef = useRef(false);
  const activeLocksRef = useRef<Set<string>>(new Set());

  const loadRecords = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [poetsRes, figuresRes, articlesRes] = await Promise.allSettled([
        fetchStaffPoets(),
        fetchStaffFigures(),
        fetchAdminArticles(),
      ]);
      if (poetsRes.status === 'fulfilled' && !poetsRes.value.migrationRequired) {
        setPoets(poetsRes.value.poets || []);
      }
      if (figuresRes.status === 'fulfilled' && figuresRes.value.ok) {
        setFigures(figuresRes.value.figures || []);
      }
      if (articlesRes.status === 'fulfilled' && Array.isArray(articlesRes.value)) {
        setPoems(articlesRes.value.filter((a) => a.kind === 'poem'));
      }
      if (
        (poetsRes.status === 'rejected' || poetsRes.value.migrationRequired) &&
        (figuresRes.status === 'rejected' || !figuresRes.value.ok)
      ) {
        setLoadError('تعذّر تحميل سجلات الشعراء والشخصيات حالياً.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRecords();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedBatchState;
        const hasPending = Object.values(parsed.statuses || {}).some(
          (s) => s === 'pending' || s === 'failed' || s === 'running'
        );
        if (parsed.selectedKeys?.length && hasPending) {
          setSavedProgressFound(true);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistProgress = (payload: PersistedBatchState) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  };

  const restoreSavedProgress = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as PersistedBatchState;
      setScope(parsed.scope);
      setMode(parsed.mode);
      setActiveActionKind(parsed.actionKind || 'enrich');
      setSelectedKeys(new Set(parsed.selectedKeys || []));
      // Reset interrupted 'running' items back to 'pending' so they resume cleanly
      const normalizedStatuses: Record<string, RunItemState> = {};
      for (const [k, v] of Object.entries(parsed.statuses || {})) {
        normalizedStatuses[k] = v === 'running' ? 'pending' : v;
      }
      setItemStates(normalizedStatuses);
      setItemErrors(parsed.errors || {});
      setItemNotes(parsed.notes || {});
      setUpdatedCount(parsed.updatedCount || 0);
      setUnchangedCount(parsed.unchangedCount || 0);
      setNeedsReviewCount(parsed.needsReviewCount || 0);
      setSavedProgressFound(false);
      toast('تمت استعادة الجلسة السابقة. يمكنك المتابعة من حيث توقفت أو إعادة محاولة الفاشل.', 'info');
    } catch {
      setSavedProgressFound(false);
    }
  };

  const poetItems = useMemo<NormalizedItem[]>(
    () =>
      poets.map((p) => {
        const comp = computePoetCompleteness(
          p as unknown as Record<string, unknown>,
          (p.notable_works || []).length,
          p.published_poems_count || 0
        );
        const score =
          typeof p.completeness_score === 'number' && p.completeness_score > 0
            ? p.completeness_score
            : comp.score;
        const missing =
          Array.isArray(p.missing_fields) && p.missing_fields.length > 0
            ? p.missing_fields
            : comp.missingFields;
        return {
          key: `poet:${p.id}`,
          id: p.id,
          entityKind: 'poet',
          name: p.full_name,
          subtitle: [p.era, p.country, p.poetic_school].filter(Boolean).join(' · ') || 'شاعر',
          avatarUrl: p.avatar_url,
          status: p.status,
          score,
          missingFields: missing,
          englishName: p.english_name,
        };
      }),
    [poets]
  );

  const figureItems = useMemo<NormalizedItem[]>(
    () =>
      figures.map((f) => {
        const comp = computeFigureCompleteness(
          f as unknown as Record<string, unknown>,
          (f.works || []).length
        );
        const score =
          typeof f.completeness_score === 'number' && f.completeness_score > 0
            ? f.completeness_score
            : comp.score;
        const missing =
          Array.isArray(f.missing_fields) && f.missing_fields.length > 0
            ? f.missing_fields
            : comp.missingFields;
        return {
          key: `figure:${f.id}`,
          id: f.id,
          entityKind: 'figure',
          name: f.full_name,
          subtitle: [f.primary_role, f.nationality].filter(Boolean).join(' · ') || 'شخصية',
          avatarUrl: f.avatar_url,
          status: f.status,
          score,
          missingFields: missing,
          englishName: f.english_name,
        };
      }),
    [figures]
  );

  const poemItems = useMemo<NormalizedItem[]>(
    () =>
      poems.map((pm) => {
        const poetName = resolvePoemPoetName(pm);
        const hasBody = (pm.body_text || '').trim().length >= 30;
        const missing: string[] = [];
        if (!poetName) missing.push('اسم الشاعر');
        if (!pm.poet_id) missing.push('ربط الشاعر في الموسوعة');
        if (!hasBody) missing.push('النص الشعري');
        const score = Math.round(((3 - missing.length) / 3) * 100);
        return {
          key: `poem:${pm.id}`,
          id: pm.id,
          entityKind: 'poem',
          name: pm.title,
          subtitle: [poetName || 'شاعر غير محدد', pm.poetry_type || 'قصيدة'].join(' · '),
          status: pm.status,
          score,
          missingFields: missing,
        };
      }),
    [poems]
  );

  const allItems = useMemo<NormalizedItem[]>(() => {
    if (scope === 'poets') return poetItems;
    if (scope === 'figures') return figureItems;
    if (scope === 'poems') return poemItems;
    if (scope === 'portraits') {
      return [...poetItems, ...figureItems].sort((a, b) => (a.avatarUrl ? 1 : 0) - (b.avatarUrl ? 1 : 0));
    }
    // 'works' or 'all'
    return [...poetItems, ...figureItems];
  }, [scope, poetItems, figureItems, poemItems]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems
      .filter((item) => {
        if (onlyIncomplete && item.score >= 75 && item.missingFields.length === 0) return false;
        if (scope === 'portraits' && onlyIncomplete && item.avatarUrl) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.missingFields.some((m) => m.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.score - b.score);
  }, [allItems, search, onlyIncomplete, scope]);

  const metrics = useMemo(() => {
    const keys = Array.from(selectedKeys);
    let completed = 0;
    let failed = 0;
    let pending = 0;
    let processed = 0;
    let rowNeedsReview = 0;
    let rowUnchanged = 0;
    for (const k of keys) {
      const s = itemStates[k];
      if (s === 'completed') {
        completed++;
        processed++;
      } else if (s === 'unchanged') {
        rowUnchanged++;
        processed++;
      } else if (s === 'needs_review') {
        rowNeedsReview++;
        processed++;
      } else if (s === 'failed') {
        failed++;
        processed++;
      } else {
        pending++;
      }
    }
    return {
      total: keys.length,
      processed,
      completed,
      updated: updatedCount,
      unchanged: Math.max(unchangedCount, rowUnchanged),
      needsReview: Math.max(needsReviewCount, rowNeedsReview),
      failed,
      remaining: pending,
    };
  }, [selectedKeys, itemStates, updatedCount, unchangedCount, needsReviewCount]);

  const handleSwitchScope = (next: ScopeMode) => {
    if (running) return;
    setScope(next);
    setSelectedKeys(new Set());
    setItemStates({});
    setItemErrors({});
    setItemNotes({});
    setUpdatedCount(0);
    setUnchangedCount(0);
    setNeedsReviewCount(0);
    if (next === 'works') setMode('works');
    else if (next === 'poems') setMode('poems');
    else setMode('missing_only');
  };

  const toggleAllVisible = () => {
    if (running) return;
    const allSel = visibleItems.length > 0 && visibleItems.every((i) => selectedKeys.has(i.key));
    setSelectedKeys(allSel ? new Set() : new Set(visibleItems.map((i) => i.key)));
  };

  const toggleOne = (key: string) => {
    if (running) return;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const requestPlan = (
    label: string,
    targetKeys: string[],
    targetMode: EnrichModeOption,
    actionKind: PendingRunPlan['actionKind']
  ) => {
    if (running) return;
    if (targetKeys.length === 0) {
      toast('لا توجد عناصر مطابقة لتشغيل العملية عليها.', 'info');
      return;
    }
    setPendingPlan({ label, targetKeys, mode: targetMode, actionKind });
  };

  const executePlan = async (plan: PendingRunPlan) => {
    setPendingPlan(null);
    // Concurrency check across tabs
    try {
      const existingLock = Number(localStorage.getItem(LOCK_KEY) || 0);
      if (existingLock && Date.now() - existingLock < 45000) {
        toast('توجد عملية تحديث أخرى نشطة حالياً؛ يرجى انتظار انتهائها لمنع التعارض.', 'info');
        return;
      }
      localStorage.setItem(LOCK_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }

    const allSel = Array.from(new Set([...Array.from(selectedKeys), ...plan.targetKeys]));
    setSelectedKeys(new Set(allSel));
    setActiveActionKind(plan.actionKind);
    setMode(plan.mode);

    pauseRef.current = false;
    stopRef.current = false;
    setRunning(true);
    setPaused(false);

    const nextStates: Record<string, RunItemState> = { ...itemStates };
    const nextErrors: Record<string, string> = { ...itemErrors };
    const nextNotes: Record<string, string> = { ...itemNotes };
    const nextDiffs: Record<string, FieldDiffItem[]> = { ...itemDiffs };

    let localUpdated = updatedCount;
    let localUnchanged = unchangedCount;
    let localNeedsReview = needsReviewCount;

    for (const k of plan.targetKeys) {
      if (nextStates[k] !== 'completed') {
        nextStates[k] = 'pending';
        delete nextErrors[k];
      }
    }
    setItemStates({ ...nextStates });
    setItemErrors({ ...nextErrors });

    const byKey = new Map(allItems.map((i) => [i.key, i]));

    // Special poem relinking pass when running poem verification
    if (plan.actionKind === 'relink_poems') {
      try {
        await relinkPoemsToPoets();
      } catch {
        // non-fatal, individual verification proceeds
      }
    }

    for (const key of plan.targetKeys) {
      if (stopRef.current) break;
      while (pauseRef.current && !stopRef.current) {
        await new Promise((r) => setTimeout(r, 250));
      }
      if (stopRef.current) break;

      if (activeLocksRef.current.has(key)) continue;
      activeLocksRef.current.add(key);

      try {
        localStorage.setItem(LOCK_KEY, String(Date.now()));
      } catch {
        // ignore
      }

      const item = byKey.get(key);
      setCurrentName(item?.name || key);
      nextStates[key] = 'running';
      setItemStates({ ...nextStates });

      try {
        if (!item) throw new Error('لم يُعثر على السجل.');

        if (item.entityKind === 'poem' || plan.actionKind === 'relink_poems') {
          const poem = poems.find((p) => p.id === item.id);
          if (!poem) throw new Error('القصيدة غير موجودة.');
          const poetName = resolvePoemPoetName(poem) || '';
          const matchRes = findVerifiedPoetMatch(poetName, poets);
          const attr = verifyPoemAttribution({
            title: poem.title,
            poetName: poetName || 'غير محدد',
            fullText: poem.body_text,
            hasFullText: (poem.body_text || '').trim().length >= 30,
            rightsStatus: (poem as unknown as { rights_status?: string }).rights_status,
          });
          if (!poem.poet_id && !matchRes.match) {
            nextStates[key] = 'needs_review';
            nextNotes[key] = matchRes.ambiguous.length > 0
              ? `تشابه أسماء محتمل (${matchRes.ambiguous.map((a) => a.full_name).join('، ')}) — يحتاج تحققاً يدوياً.`
              : `الشاعر «${poetName || 'غير محدد'}» غير موجود في الموسوعة — أضف ملفه أو اربطه يدوياً.`;
            localNeedsReview++;
          } else if (attr.attributionMismatch || !attr.verified) {
            nextStates[key] = 'needs_review';
            nextNotes[key] = attr.reasons.join(' · ') || 'تحتاج مراجعة النسبة والنص.';
            localNeedsReview++;
          } else {
            nextStates[key] = 'completed';
            nextNotes[key] = `موثّقة ومرتبطة بالشاعر ${matchRes.match?.full_name || poetName}.`;
            localUnchanged++;
          }
        } else if (plan.actionKind === 'portraits') {
          if (item.avatarUrl) {
            nextStates[key] = 'unchanged';
            nextNotes[key] = 'توجد صورة محفوظة بالفعل (تم الحفاظ عليها).';
            localUnchanged++;
          } else {
            const pRes = await searchAutoPortraits({
              name: item.name,
              englishName: item.englishName,
              limit: 3,
            });
            if (!pRes.ok || !pRes.candidates?.length) {
              nextStates[key] = 'needs_review';
              nextNotes[key] = 'لم يُعثر على صورة موثّقة مطابقة.';
              localNeedsReview++;
            } else {
              const best = pRes.candidates[0];
              const imp = await importPortraitCandidate({
                candidate: best,
                subjectType: item.entityKind === 'poet' ? 'poet' : 'figure',
                subjectId: item.id,
                subjectName: item.name,
                attachToRecord: true,
              });
              if (!imp.ok) {
                nextStates[key] = 'needs_review';
                nextNotes[key] = imp.error || 'تعذّر ربط الصورة تلقائياً — راجعها يدوياً.';
                localNeedsReview++;
              } else {
                nextStates[key] = 'completed';
                nextNotes[key] = 'تم جلب وربط صورة مرشّحة للمراجعة (دون نشر).';
                localUpdated++;
              }
            }
          }
        } else if (item.entityKind === 'poet') {
          const effMode = plan.actionKind === 'works' ? 'works' : plan.mode;
          const res = await enrichPoetApi(item.id, effMode, effMode !== 'poems', effMode !== 'works');
          if (!res.ok) throw new Error(res.error || 'تعذّر استكمال بيانات الشاعر.');
          if (res.fieldDiffs?.length) nextDiffs[key] = res.fieldDiffs;
          const addedCount = (res.updatedFieldsCount || 0) + (res.worksSaved || 0) + (res.poemsSaved || 0);
          const confCount = res.conflictsCount || 0;
          if (confCount > 0) {
            nextStates[key] = 'needs_review';
            nextNotes[key] = `أُضيفت ${addedCount} معلومة · وُجد ${confCount} تعارض يحتاج مقارنة.`;
            localNeedsReview++;
            if (addedCount > 0) localUpdated++;
          } else if (addedCount > 0) {
            nextStates[key] = 'completed';
            nextNotes[key] = `تحديث: ${res.updatedFieldsCount || 0} حقل · ${res.worksSaved || 0} عمل · ${res.poemsSaved || 0} قصيدة.`;
            localUpdated++;
          } else {
            nextStates[key] = 'unchanged';
            nextNotes[key] = 'الملف محدّث ولا توجد معلومات إضافية جديدة.';
            localUnchanged++;
          }
        } else {
          const effMode = plan.actionKind === 'works' ? 'works' : plan.mode === 'poems' ? 'missing_only' : plan.mode;
          const res = await enrichFigureApi(
            item.id,
            effMode,
            effMode === 'full' || effMode === 'missing_only' || effMode === 'works'
          );
          if (!res.ok) throw new Error(res.error || 'تعذّر استكمال بيانات الشخصية.');
          if (res.fieldDiffs?.length) nextDiffs[key] = res.fieldDiffs;
          const addedCount = (res.updatedFieldsCount || 0) + (res.worksSaved || 0);
          const confCount = res.conflictsCount || 0;
          if (confCount > 0) {
            nextStates[key] = 'needs_review';
            nextNotes[key] = `أُضيفت ${addedCount} معلومة · وُجد ${confCount} تعارض يحتاج مقارنة.`;
            localNeedsReview++;
            if (addedCount > 0) localUpdated++;
          } else if (addedCount > 0) {
            nextStates[key] = 'completed';
            nextNotes[key] = `تحديث: ${res.updatedFieldsCount || 0} حقل · ${res.worksSaved || 0} عمل.`;
            localUpdated++;
          } else {
            nextStates[key] = 'unchanged';
            nextNotes[key] = 'الملف محدّث ولا توجد معلومات إضافية جديدة.';
            localUnchanged++;
          }
        }
      } catch (err) {
        nextStates[key] = 'failed';
        nextErrors[key] = err instanceof Error ? err.message : 'فشلت العملية.';
      } finally {
        activeLocksRef.current.delete(key);
      }

      setItemStates({ ...nextStates });
      setItemErrors({ ...nextErrors });
      setItemNotes({ ...nextNotes });
      setItemDiffs({ ...nextDiffs });
      setUpdatedCount(localUpdated);
      setUnchangedCount(localUnchanged);
      setNeedsReviewCount(localNeedsReview);

      persistProgress({
        scope,
        mode: plan.mode,
        actionKind: plan.actionKind,
        selectedKeys: allSel,
        statuses: nextStates,
        errors: nextErrors,
        notes: nextNotes,
        updatedCount: localUpdated,
        unchangedCount: localUnchanged,
        needsReviewCount: localNeedsReview,
      });
    }

    try {
      localStorage.removeItem(LOCK_KEY);
    } catch {
      // ignore
    }
    setCurrentName(null);
    setRunning(false);
    setPaused(false);
    await loadRecords();
    if (stopRef.current) {
      toast('تم إيقاف الدفعة وحفظ التقدّم. يمكنك الاستئناف في أي وقت.', 'info');
    } else {
      toast(
        `اكتملت العملية: ${localUpdated} محدّث · ${localUnchanged} دون تغيير · ${localNeedsReview} للمراجعة. لم يُنشر أي عنصر تلقائياً.`,
        localNeedsReview > 0 ? 'info' : 'success'
      );
    }
  };

  const progressPct = metrics.total > 0 ? Math.round((metrics.processed / metrics.total) * 100) : 0;
  const selectedArr = Array.from(selectedKeys);
  const failedKeys = selectedArr.filter((k) => itemStates[k] === 'failed');
  const pendingKeys = selectedArr.filter(
    (k) => itemStates[k] !== 'completed' && itemStates[k] !== 'unchanged' && itemStates[k] !== 'running'
  );
  const allVisibleKeys = visibleItems.map((i) => i.key);

  return (
    <div className="space-y-4">
      <AdminNotice
        tone="info"
        title="تحديث واستكمال الملفات القديمة والحديثة — دون حذف أو نشر تلقائي"
        description="يفحص الملفات الموجودة ويبحث عن معلومات حقيقية موثّقة فقط. عند وجود تعارض مع معلومة قديمة محفوظة، يُحفظ التغيير المقترح للمقارنة والمراجعة اليدوية بدلاً من الكتابة فوقه."
      />

      {savedProgressFound && !running && (
        <AdminNotice
          tone="warning"
          title="توجد جلسة تحديث غير مكتملة"
          description="تم حفظ تقدّم تشغيل سابق. يمكنك الاستئناف من حيث توقفت أو إعادة محاولة العناصر الفاشلة."
          action={
            <div className="flex items-center gap-2">
              <AdminButton size="sm" variant="warning" onClick={restoreSavedProgress}>
                استعادة الجلسة
              </AdminButton>
              <AdminButton
                size="sm"
                variant="ghost"
                onClick={() => {
                  try {
                    localStorage.removeItem(STORAGE_KEY);
                  } catch {
                    // ignore
                  }
                  setSavedProgressFound(false);
                }}
              >
                تجاهل
              </AdminButton>
            </div>
          }
        />
      )}

      {/* Controls & Action Buttons */}
      <AdminSurface padding="md" className="space-y-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <AdminSegmentedControl
              ariaLabel="نطاق التحديث"
              value={scope}
              onChange={handleSwitchScope}
              options={[
                { id: 'poets', label: 'الشعراء', count: poets.length, icon: <Feather className="w-3.5 h-3.5" /> },
                { id: 'figures', label: 'الشخصيات', count: figures.length, icon: <UserRound className="w-3.5 h-3.5" /> },
                { id: 'poems', label: 'القصائد', count: poems.length, icon: <ShieldCheck className="w-3.5 h-3.5" /> },
                { id: 'works', label: 'الأعمال', icon: <BookOpen className="w-3.5 h-3.5" /> },
                { id: 'portraits', label: 'الصور', icon: <ImageIcon className="w-3.5 h-3.5" /> },
                { id: 'all', label: 'جميع الملفات', count: poets.length + figures.length, icon: <Layers className="w-3.5 h-3.5" /> },
              ]}
            />
            <AdminButton
              variant="secondary"
              size="sm"
              disabled={running}
              loading={loading}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={() => void loadRecords()}
            >
              تحديث القائمة
            </AdminButton>
          </div>

          {/* Primary Bulk Update Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t admin-glass-divider">
            {!running ? (
              <>
                <AdminButton
                  variant="primary"
                  size="sm"
                  disabled={selectedArr.length === 0}
                  icon={<Play className="w-3.5 h-3.5" />}
                  onClick={() =>
                    requestPlan(
                      'تحديث المحدد',
                      selectedArr,
                      scope === 'works' ? 'works' : mode,
                      scope === 'poems' ? 'relink_poems' : scope === 'portraits' ? 'portraits' : scope === 'works' ? 'works' : 'enrich'
                    )
                  }
                >
                  تحديث المحدد ({selectedArr.length})
                </AdminButton>

                <AdminButton
                  variant="secondary"
                  size="sm"
                  disabled={allVisibleKeys.length === 0}
                  icon={<Layers className="w-3.5 h-3.5" />}
                  onClick={() =>
                    requestPlan(
                      'تحديث جميع الملفات',
                      allVisibleKeys,
                      scope === 'works' ? 'works' : mode,
                      scope === 'poems' ? 'relink_poems' : scope === 'portraits' ? 'portraits' : scope === 'works' ? 'works' : 'enrich'
                    )
                  }
                >
                  تحديث جميع الملفات ({allVisibleKeys.length})
                </AdminButton>

                {scope !== 'poems' && scope !== 'portraits' && (
                  <>
                    <AdminButton
                      variant="soft"
                      size="sm"
                      disabled={selectedArr.length === 0}
                      onClick={() =>
                        requestPlan('استكمال النواقص للمحدد', selectedArr, 'missing_only', 'enrich')
                      }
                    >
                      استكمال النواقص للمحدد
                    </AdminButton>

                    <AdminButton
                      variant="soft"
                      size="sm"
                      disabled={allVisibleKeys.length === 0}
                      onClick={() =>
                        requestPlan('استكمال النواقص للجميع', allVisibleKeys, 'missing_only', 'enrich')
                      }
                    >
                      استكمال النواقص للجميع
                    </AdminButton>

                    <AdminButton
                      variant="secondary"
                      size="sm"
                      disabled={selectedArr.length === 0 && allVisibleKeys.length === 0}
                      icon={<ShieldCheck className="w-3.5 h-3.5" />}
                      onClick={() =>
                        requestPlan(
                          'إعادة التحقق من المعلومات',
                          selectedArr.length > 0 ? selectedArr : allVisibleKeys,
                          'full',
                          'reverify'
                        )
                      }
                    >
                      إعادة التحقق من المعلومات
                    </AdminButton>

                    <AdminButton
                      variant="secondary"
                      size="sm"
                      disabled={selectedArr.length === 0 && allVisibleKeys.length === 0}
                      icon={<BookOpen className="w-3.5 h-3.5" />}
                      onClick={() =>
                        requestPlan(
                          'تحديث الأعمال والمؤلفات',
                          selectedArr.length > 0 ? selectedArr : allVisibleKeys,
                          'works',
                          'works'
                        )
                      }
                    >
                      تحديث الأعمال والمؤلفات
                    </AdminButton>
                  </>
                )}

                {scope !== 'poems' && (
                  <AdminButton
                    variant="secondary"
                    size="sm"
                    disabled={selectedArr.length === 0 && allVisibleKeys.length === 0}
                    icon={<ImageIcon className="w-3.5 h-3.5" />}
                    onClick={() =>
                      requestPlan(
                        'إعادة البحث عن الصور',
                        selectedArr.length > 0 ? selectedArr : allVisibleKeys,
                        'missing_only',
                        'portraits'
                      )
                    }
                  >
                    إعادة البحث عن الصور
                  </AdminButton>
                )}

                {pendingKeys.length > 0 && metrics.processed > 0 && (
                  <AdminButton
                    variant="warning"
                    size="sm"
                    icon={<Play className="w-3.5 h-3.5" />}
                    onClick={() => requestPlan('استئناف المتبقي', pendingKeys, mode, activeActionKind)}
                  >
                    استئناف المتبقي ({pendingKeys.length})
                  </AdminButton>
                )}

                {failedKeys.length > 0 && (
                  <AdminButton
                    variant="danger"
                    size="sm"
                    icon={<RotateCcw className="w-3.5 h-3.5" />}
                    onClick={() => requestPlan('إعادة الفاشل', failedKeys, mode, activeActionKind)}
                  >
                    إعادة الفاشل ({failedKeys.length})
                  </AdminButton>
                )}
              </>
            ) : (
              <>
                <AdminButton
                  variant="secondary"
                  size="sm"
                  icon={paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  onClick={() => {
                    pauseRef.current = !pauseRef.current;
                    setPaused(pauseRef.current);
                  }}
                >
                  {paused ? 'استئناف' : 'إيقاف مؤقت'}
                </AdminButton>
                <AdminButton
                  variant="danger"
                  size="sm"
                  icon={<Square className="w-3.5 h-3.5" />}
                  onClick={() => {
                    stopRef.current = true;
                  }}
                >
                  إيقاف وحفظ التقدم
                </AdminButton>
              </>
            )}
          </div>
        </div>

        {/* 7 Execution KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          <AdminStatCard label="المعالجة" value={metrics.processed} tone="accent" />
          <AdminStatCard label="المكتملة" value={metrics.completed} tone="success" />
          <AdminStatCard label="المحدّثة" value={metrics.updated} tone="success" />
          <AdminStatCard label="دون تغيير" value={metrics.unchanged} tone="default" />
          <AdminStatCard label="تحتاج مراجعة" value={metrics.needsReview} tone={metrics.needsReview > 0 ? 'warning' : 'default'} />
          <AdminStatCard label="الفاشلة" value={metrics.failed} tone={metrics.failed > 0 ? 'danger' : 'default'} />
          <AdminStatCard label="المتبقية" value={metrics.remaining} tone="default" />
        </div>

        {(running || metrics.processed > 0) && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>
                {running
                  ? paused
                    ? 'العملية متوقفة مؤقتاً...'
                    : `جارٍ معالجة: ${currentName || '...'}`
                  : 'تقدّم الدفعة الحالية'}
              </span>
              <span className="font-bold tabular-nums text-ink">{progressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[var(--admin-subtle-bg)] overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Filter Row */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t admin-glass-divider">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو النواقص..."
              className="admin-input w-full min-h-[38px] pr-9 pl-3 text-xs"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-secondary cursor-pointer select-none px-1">
            <input
              type="checkbox"
              checked={onlyIncomplete}
              onChange={(e) => setOnlyIncomplete(e.target.checked)}
              className="accent-[var(--brand-accent)]"
            />
            <span>الناقصة فقط</span>
          </label>
          <AdminButton
            variant="secondary"
            size="sm"
            disabled={running || visibleItems.length === 0}
            onClick={toggleAllVisible}
          >
            {visibleItems.length > 0 && visibleItems.every((i) => selectedKeys.has(i.key))
              ? 'إلغاء تحديد الظاهر'
              : `تحديد كل الظاهر (${visibleItems.length})`}
          </AdminButton>
        </div>
      </AdminSurface>

      {/* Item List */}
      {loadError ? (
        <AdminNotice tone="error" description={loadError} />
      ) : loading ? (
        <AdminSurface padding="lg" className="text-center text-xs text-ink-muted">
          جارٍ تحميل السجلات وفحص نسبة الاكتمال...
        </AdminSurface>
      ) : visibleItems.length === 0 ? (
        <AdminSurface padding="lg" className="text-center space-y-1">
          <p className="text-sm font-bold text-ink">لا توجد عناصر مطابقة</p>
          <p className="text-xs text-ink-muted">جرّب إلغاء التصفية أو تغيير عبارة البحث.</p>
        </AdminSurface>
      ) : (
        <AdminSurface padding="none" className="overflow-hidden divide-y admin-glass-divider">
          {visibleItems.map((item) => {
            const checked = selectedKeys.has(item.key);
            const runState = itemStates[item.key];
            const errMsg = itemErrors[item.key];
            const noteMsg = itemNotes[item.key];
            const diffs = itemDiffs[item.key] || [];
            const conflictCount = diffs.filter((d) => d.status === 'conflict').length;
            return (
              <div
                key={item.key}
                onClick={() => toggleOne(item.key)}
                className={`p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors ${
                  checked ? 'bg-[var(--brand-accent-soft)]/50' : 'hover:bg-[var(--admin-glass-hover)]/60'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={running}
                    onChange={() => {}}
                    className="w-4 h-4 accent-[var(--brand-accent)] shrink-0 cursor-pointer"
                    aria-label={`تحديد ${item.name}`}
                  />
                  {item.entityKind !== 'poem' && (
                    <AdminAvatar src={item.avatarUrl} name={item.name} size="md" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-bold text-ink truncate">{item.name}</span>
                      <AdminStatusLabel
                        label={
                          item.entityKind === 'poet'
                            ? 'شاعر'
                            : item.entityKind === 'figure'
                            ? 'شخصية'
                            : 'قصيدة'
                        }
                        tone="neutral"
                      />
                      <AdminStatusLabel
                        label={
                          item.status === 'published'
                            ? 'منشور'
                            : item.status === 'in_review'
                            ? 'قيد المراجعة'
                            : item.status === 'archived'
                            ? 'مؤرشف'
                            : 'مسودة'
                        }
                        tone={articleStatusTone(item.status)}
                      />
                    </div>
                    <p className="text-[11px] text-ink-muted truncate">{item.subtitle}</p>
                    <AdminCompletenessBar score={item.score} missingFields={item.missingFields} />
                    {noteMsg && (
                      <p className="text-[11px] text-ink-secondary font-medium">{noteMsg}</p>
                    )}
                    {errMsg && (
                      <p className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                        سبب التعذّر: {errMsg}
                      </p>
                    )}
                  </div>
                </div>

                <div
                  className="shrink-0 flex flex-wrap items-center gap-2 self-end sm:self-center"
                  onClick={(e) => e.stopPropagation()}
                >
                  {diffs.length > 0 && (
                    <AdminButton
                      size="xs"
                      variant={conflictCount > 0 ? 'warning' : 'soft'}
                      icon={<GitCompare className="w-3.5 h-3.5" />}
                      onClick={() => setDiffTarget(item)}
                    >
                      {conflictCount > 0 ? `مراجعة تعارض (${conflictCount})` : `عرض التحديثات (${diffs.length})`}
                    </AdminButton>
                  )}

                  {runState === 'running' && (
                    <span className="text-xs font-semibold text-accent inline-flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      جارٍ العمل
                    </span>
                  )}
                  {runState === 'completed' && (
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      مكتمل
                    </span>
                  )}
                  {runState === 'unchanged' && (
                    <span className="text-xs font-semibold text-ink-muted">دون تغيير</span>
                  )}
                  {runState === 'needs_review' && (
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                      <AlertTriangle className="w-4 h-4" />
                      مراجعة
                    </span>
                  )}
                  {runState === 'failed' && (
                    <span className="text-xs font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1">
                      <XCircle className="w-4 h-4" />
                      تعذّر
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </AdminSurface>
      )}

      {/* Pre-Run Confirmation Summary Modal */}
      <AdminModal
        open={Boolean(pendingPlan)}
        onClose={() => setPendingPlan(null)}
        title={`تأكيد بدء: ${pendingPlan?.label || ''}`}
        description="تُنفّذ العملية على دفعة منظمة مع حفظ التقدّم وإمكانية الإيقاف والاستئناف. لن يُنشر أي عنصر تلقائياً."
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2">
            <AdminButton variant="secondary" size="md" onClick={() => setPendingPlan(null)}>
              إلغاء
            </AdminButton>
            <AdminButton
              variant="primary"
              size="md"
              icon={<Play className="w-4 h-4" />}
              onClick={() => pendingPlan && void executePlan(pendingPlan)}
            >
              بدء التنفيذ ({pendingPlan?.targetKeys.length || 0})
            </AdminButton>
          </div>
        }
      >
        {pendingPlan && (
          <div className="space-y-2 text-xs text-ink-secondary leading-relaxed">
            <p>
              سيتم فحص ومعالجة <strong className="text-ink tabular-nums">{pendingPlan.targetKeys.length}</strong>{' '}
              عنصر.
            </p>
            <p>
              • لا يتم حذف أو استبدال أي معلومة صحيحة محفوظة تلقائياً.
            </p>
            <p>
              • عند اكتشاف أي تعارض بين القديم والجديد، يُعرض لك للمقارنة والقرار اليدوي.
            </p>
            <p>• لا تتغير حالات النشر أبداً إلا بموافقتك المباشرة.</p>
          </div>
        )}
      </AdminModal>

      {/* Field Comparison & Conflict Resolution Modal */}
      <FieldDiffModal
        open={Boolean(diffTarget)}
        onClose={() => setDiffTarget(null)}
        entityName={diffTarget?.name || ''}
        entityTypeLabel={diffTarget?.entityKind === 'poet' ? 'ملف الشاعر' : 'ملف الشخصية'}
        diffs={diffTarget ? itemDiffs[diffTarget.key] || [] : []}
        onApproveConflict={
          diffTarget && diffTarget.entityKind !== 'poem'
            ? async (field, newValue) => {
                if (diffTarget.entityKind === 'poet') {
                  await updatePoet(diffTarget.id, { [field]: newValue } as Record<string, unknown>);
                } else {
                  const res = await updateStaffFigure(diffTarget.id, { [field]: newValue } as Record<string, unknown>);
                  if (!res.ok) throw new Error(res.error || 'تعذّر اعتماد التعديل.');
                }
                toast('تم اعتماد التحديث المقترح بنجاح.', 'success');
                await loadRecords();
              }
            : undefined
        }
      />
    </div>
  );
}
