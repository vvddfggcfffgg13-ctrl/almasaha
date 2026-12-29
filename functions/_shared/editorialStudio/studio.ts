/**
 * ALMASAHA AI Editorial Production Studio (Founder-only).
 *
 * Manages:
 *   - Studio settings (strictly auto-publish OFF by default!)
 *   - Batch planning & step-by-step independent generation
 *   - Real archive deduplication before generating articles
 *   - Real global image search via `globalSearch.ts` (NO Pexels/Unsplash)
 *   - Cover blueprint preparation (connects directly to existing Cover Studio)
 *   - Saving articles as `draft` in Supabase `articles` (never auto-published without explicit policy + gates)
 *   - Server-side background scheduled production (daily/weekly/monthly/continuous)
 *   - Mutex lock preventing overlapping scheduled/manual runs
 */

import { runAiCompletion } from '../ai/providers.ts';
import { resolveCredentialChain, type VaultAuthContext } from '../ai/vault.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import { runGlobalImageSearch, type GlobalMediaRuntimeEnv } from '../media/globalSearch.ts';
import { checkTopicAgainstArchive, type ArchiveReferenceItem } from './dedup.ts';
import {
  createDefaultEditorialStudioSettings,
  EDITORIAL_STUDIO_DOMAINS,
  type EditorialStudioBatch,
  type EditorialStudioBatchItem,
  type EditorialStudioDomain,
  type EditorialStudioSchedule,
  type EditorialStudioSettings,
} from '../../../src/lib/mediaStudioTypes.ts';

const SETTINGS_KEY = 'editorial_studio_config_v1';
const BATCHES_KEY = 'editorial_studio_batches_v1';
const SCHEDULES_KEY = 'editorial_studio_schedules_v1';

let memorySettings: EditorialStudioSettings = createDefaultEditorialStudioSettings();
let memoryBatches: EditorialStudioBatch[] = [];
let memorySchedules: EditorialStudioSchedule[] = [];

// Mutex lock for concurrent batch / scheduler safety
let studioRunLockSince = 0;
const LOCK_STALE_MS = 10 * 60_000;

export function isEditorialStudioLocked(nowMs = Date.now()): boolean {
  if (!studioRunLockSince) return false;
  if (nowMs - studioRunLockSince > LOCK_STALE_MS) {
    studioRunLockSince = 0;
    return false;
  }
  return true;
}

export type StudioEnv = AiRuntimeEnv & GlobalMediaRuntimeEnv & { NEWS_GEMINI_API_KEY?: string };

function getSupabaseCfg(env: StudioEnv): { url: string; serviceRole: string; anonKey: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRole = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || (!anonKey && !serviceRole)) return null;
  return { url, serviceRole, anonKey };
}

function dbHeaders(env: StudioEnv, vaultAuth?: VaultAuthContext): Record<string, string> {
  const cfg = getSupabaseCfg(env);
  const apiKey = cfg?.serviceRole || cfg?.anonKey || '';
  const bearer = cfg?.serviceRole || vaultAuth?.accessToken || cfg?.anonKey || '';
  return {
    apikey: apiKey,
    Authorization: `Bearer ${bearer}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

async function readSetting<T>(env: StudioEnv, key: string, fallback: T, vaultAuth?: VaultAuthContext): Promise<T> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) return fallback;
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(key)}&select=value&limit=1`,
      { method: 'GET', headers: dbHeaders(env, vaultAuth) }
    );
    if (!res.ok) return fallback;
    const rows = (await res.json()) as Array<{ value?: T }>;
    return rows?.[0]?.value ?? fallback;
  } catch {
    return fallback;
  }
}

async function writeSetting<T>(env: StudioEnv, key: string, value: T, vaultAuth?: VaultAuthContext): Promise<boolean> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) return true;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/site_settings?on_conflict=key`, {
      method: 'POST',
      headers: { ...dbHeaders(env, vaultAuth), Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ key, value }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function readStudioSettings(env: StudioEnv, vaultAuth?: VaultAuthContext): Promise<EditorialStudioSettings> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) return { ...memorySettings };
  const raw = await readSetting<Partial<EditorialStudioSettings>>(env, SETTINGS_KEY, {}, vaultAuth);
  const def = createDefaultEditorialStudioSettings();
  return {
    ...def,
    ...raw,
    publishPolicy: {
      ...def.publishPolicy,
      ...(raw.publishPolicy || {}),
      // Force safe boolean type
      autoPublishEnabled: Boolean(raw.publishPolicy?.autoPublishEnabled ?? false),
    },
  };
}

export async function writeStudioSettings(
  env: StudioEnv,
  settings: EditorialStudioSettings,
  vaultAuth?: VaultAuthContext
): Promise<EditorialStudioSettings> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) {
    memorySettings = settings;
    return settings;
  }
  await writeSetting(env, SETTINGS_KEY, settings, vaultAuth);
  return settings;
}

export async function readStudioBatches(env: StudioEnv, vaultAuth?: VaultAuthContext): Promise<EditorialStudioBatch[]> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) return [...memoryBatches];
  const raw = await readSetting<{ items?: EditorialStudioBatch[] }>(env, BATCHES_KEY, { items: [] }, vaultAuth);
  return Array.isArray(raw?.items) ? raw.items : [];
}

export async function writeStudioBatches(env: StudioEnv, batches: EditorialStudioBatch[], vaultAuth?: VaultAuthContext): Promise<void> {
  const trimmed = batches.slice(0, 30);
  const cfg = getSupabaseCfg(env);
  if (!cfg) {
    memoryBatches = trimmed;
    return;
  }
  await writeSetting(env, BATCHES_KEY, { version: 1, updatedAt: new Date().toISOString(), items: trimmed }, vaultAuth);
}

export async function readStudioSchedules(env: StudioEnv, vaultAuth?: VaultAuthContext): Promise<EditorialStudioSchedule[]> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) return [...memorySchedules];
  const raw = await readSetting<{ items?: EditorialStudioSchedule[] }>(env, SCHEDULES_KEY, { items: [] }, vaultAuth);
  return Array.isArray(raw?.items) ? raw.items : [];
}

export async function writeStudioSchedules(env: StudioEnv, schedules: EditorialStudioSchedule[], vaultAuth?: VaultAuthContext): Promise<void> {
  const trimmed = schedules.slice(0, 20);
  const cfg = getSupabaseCfg(env);
  if (!cfg) {
    memorySchedules = trimmed;
    return;
  }
  await writeSetting(env, SCHEDULES_KEY, { version: 1, updatedAt: new Date().toISOString(), items: trimmed }, vaultAuth);
}

export async function fetchMagazineArchiveForDedup(
  env: StudioEnv,
  vaultAuth?: VaultAuthContext
): Promise<ArchiveReferenceItem[]> {
  const items: ArchiveReferenceItem[] = [];
  const cfg = getSupabaseCfg(env);
  if (cfg) {
    try {
      const res = await fetch(
        `${cfg.url}/rest/v1/articles?select=id,title,excerpt,status&order=created_at.desc&limit=400`,
        { method: 'GET', headers: dbHeaders(env, vaultAuth) }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{ id: string; title: string; excerpt?: string; status: string }>;
        for (const r of rows) {
          if (r.title) items.push({ id: r.id, title: r.title, summary: r.excerpt || '', status: r.status });
        }
      }
    } catch {
      // Continue with batch items if DB read fails transiently
    }
  }

  const batches = await readStudioBatches(env, vaultAuth);
  for (const b of batches.slice(0, 10)) {
    for (const it of b.items) {
      if (it.status !== 'excluded' && it.title) {
        items.push({ id: it.id, title: it.title, summary: it.summary, status: `batch:${it.status}` });
      }
    }
  }
  return items;
}

function getDomainMeta(id: EditorialStudioDomain) {
  return EDITORIAL_STUDIO_DOMAINS.find((d) => d.id === id) || EDITORIAL_STUDIO_DOMAINS[0];
}

function countArabicWords(blocks: EditorialStudioBatchItem['blocks']): number {
  const txt = blocks
    .map((b) => [b.title || '', b.text || '', (b.items || []).join(' ')].join(' '))
    .join(' ');
  return txt.trim().split(/\s+/).filter(Boolean).length;
}

function slugifyArabicTitle(title: string): string {
  const base = title
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70);
  return `${base || 'article'}-${Date.now().toString(36).slice(-5)}`;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = String(raw || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function planEditorialBatch(params: {
  env: StudioEnv;
  vaultAuth?: VaultAuthContext;
  requestText: string;
  count: number;
  domains: EditorialStudioDomain[];
  minWordCount: number;
  mode: 'instant' | 'scheduled';
  scheduleId?: string;
  createdBy: string;
}): Promise<EditorialStudioBatch> {
  const count = Math.max(1, Math.min(25, Math.round(params.count || 5)));
  const domains: EditorialStudioDomain[] =
    params.domains.length > 0 ? params.domains : ['philosophy', 'culture', 'society', 'history', 'science'];
  const minWordCount = Math.max(400, Math.min(3500, Math.round(params.minWordCount || 1000)));
  const settings = await readStudioSettings(params.env, params.vaultAuth);
  const archive = await fetchMagazineArchiveForDedup(params.env, params.vaultAuth);
  const now = new Date().toISOString();

  // Distribute count evenly across selected domains
  const distributedDomains: EditorialStudioDomain[] = Array.from(
    { length: count },
    (_, i) => domains[i % domains.length]
  );

  // Ask AI to propose distinct non-duplicated topics if a key exists; otherwise create clear topic slots requiring AI key at run time
  let plannedSlots: Array<{ topic: string; angle: string }> = distributedDomains.map((d, idx) => ({
    topic: `موضوع تحريري مقترح في مجال ${getDomainMeta(d).labelAr} #${idx + 1}`,
    angle: `زاوية تحليلية جديدة ومختلفة عن الأرشيف ضمن طلب: ${params.requestText.slice(0, 90)}`,
  }));

  try {
    const { chain } = await resolveCredentialChain(params.env, params.vaultAuth);
    const cred = chain.find((c) => c.apiKey?.trim());
    if (cred) {
      const existingTitles = archive
        .slice(0, 60)
        .map((a) => `- ${a.title}`)
        .join('\n');
      const domainListText = distributedDomains.map((d, i) => `${i + 1}. ${getDomainMeta(d).labelAr}`).join('\n');
      const raw = await runAiCompletion({
        provider: cred.provider,
        model: cred.model,
        apiKey: cred.apiKey,
        systemInstruction:
          'أنت مدير تحرير مجلة المساحة الثقافية الفكرية. مهمتك اقتراح عناوين وموضوعات مقالات أصلية متنوعة غير مكررة. ' +
          'أعد JSON صالحاً فقط بالشكل: {"topics":[{"topic":"...","angle":"..."}]} بنفس عدد العناصر المطلوب بالضبط. ' +
          'ممنوع تكرار أي فكرة أو عنوان موجود في الأرشيف المرفق. نوّع المداخل وزوايا المعالجة.',
        prompt:
          `طلب المؤسس: ${params.requestText}\n` +
          `المجالات المطلوبة بالترتيب:\n${domainListText}\n` +
          (settings.excludedTopics.length > 0 ? `الموضوعات المستبعدة: ${settings.excludedTopics.join('، ')}\n` : '') +
          `عناوين الأرشيف الحالي لتجنّب تكرارها:\n${existingTitles || '(لا توجد عناوين بعد)'}`,
        taskMode: 'editor_short',
        timeoutMsOverride: 25_000,
      });
      const parsed = extractJsonObject(raw);
      const arr = Array.isArray(parsed?.topics) ? parsed.topics : [];
      if (arr.length > 0) {
        plannedSlots = distributedDomains.map((d, i) => {
          const entry = arr[i] as { topic?: string; angle?: string } | undefined;
          return {
            topic: String(entry?.topic || plannedSlots[i].topic).slice(0, 140),
            angle: String(entry?.angle || plannedSlots[i].angle).slice(0, 260),
          };
        });
      }
    }
  } catch {
    // Graceful degradation: slots stay queued and honest errors appear if AI key is missing when generating
  }

  const items: EditorialStudioBatchItem[] = distributedDomains.map((domain, idx) => {
    const meta = getDomainMeta(domain);
    const slot = plannedSlots[idx];
    const dedup = checkTopicAgainstArchive(
      { title: slot.topic, summary: slot.angle },
      archive,
      settings.publishPolicy.blockIfDuplicateScoreAbove
    );
    return {
      id: `item_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      index: idx + 1,
      domain,
      categorySlug: meta.categorySlug,
      plannedTopic: slot.topic,
      angleNote: slot.angle,
      title: slot.topic,
      subtitle: '',
      summary: slot.angle,
      wordCount: 0,
      targetWordCount: minWordCount,
      blocks: [],
      sources: [],
      duplicateCheck: dedup,
      qualityCheck: { passed: false, issues: [], checkedAt: now },
      imageCandidate: null,
      imageNeedsAiGeneration: false,
      coverBlueprint: {
        title: slot.topic,
        subtitle: '',
        categoryLabel: meta.labelAr,
        templateHint: idx % 2 === 0 ? 'broadsheet_right' : 'split_framed',
      },
      status: 'planned',
      reviewStatus: 'pending',
      createdAt: now,
      updatedAt: now,
    };
  });

  const batch: EditorialStudioBatch = {
    id: `batch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    requestText: params.requestText.trim().slice(0, 600),
    totalRequested: count,
    domains,
    minWordCount,
    mode: params.mode,
    scheduleId: params.scheduleId,
    status: 'planning',
    completedCount: 0,
    failedCount: 0,
    savedCount: 0,
    items,
    logs: [
      {
        at: now,
        level: 'info',
        message: `تم تخطيط دفعة من ${count} مادة عبر ${domains.length} مجالات وفحص ${archive.length} مادة في الأرشيف لمنع التكرار.`,
      },
    ],
    createdBy: params.createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const existing = await readStudioBatches(params.env, params.vaultAuth);
  await writeStudioBatches(params.env, [batch, ...existing], params.vaultAuth);
  return batch;
}

export function evaluatePublishGates(
  item: EditorialStudioBatchItem,
  settings: EditorialStudioSettings
): { allowed: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const policy = settings.publishPolicy;

  if (!policy.autoPublishEnabled) {
    reasons.push('النشر التلقائي مغلق افتراضياً — تُحفظ المادة كمسودة للمراجعة.');
    return { allowed: false, reasons };
  }
  if (!policy.allowedDomains.includes(item.domain)) {
    reasons.push('هذا المجال غير مشمول في النشر التلقائي.');
  }
  if (item.duplicateCheck.isDuplicate) {
    reasons.push(`نسبة التشابه الدلالي (${item.duplicateCheck.highestScore}%) تتجاوز الحد المسموح.`);
  }
  if (policy.requireReviewPassed && !item.qualityCheck.passed) {
    reasons.push('المادة لم تجتز فحص الجودة التحريري.');
  }
  if (policy.requireVerifiedSources && item.sources.length === 0) {
    reasons.push('لا توجد مراجع/مصادر موثّقة مرتبطة بالمادة.');
  }
  if (
    policy.requireClearedImageRights &&
    item.imageRightsStatus !== 'reusable_open' &&
    item.imageRightsStatus !== 'external_licensed' &&
    item.imageRightsStatus !== 'ai_generated' &&
    item.imageRightsStatus !== 'user_uploaded'
  ) {
    reasons.push('حقوق الصورة غير محسومة أو غير متوفرة.');
  }
  if (policy.requireCoverDesign && !item.coverBlueprint?.savedCoverUrl) {
    reasons.push('تصميم الغلاف التحريري غير مكتمل.');
  }
  if (!item.savedArticleId && item.status !== 'ready_draft') {
    reasons.push('المادة غير مكتملة أو غير محفوظة.');
  }

  return { allowed: reasons.length === 0, reasons };
}

async function saveBatchItemDraftToSupabase(
  env: StudioEnv,
  item: EditorialStudioBatchItem,
  publishNow: boolean,
  vaultAuth?: VaultAuthContext
): Promise<{ ok: boolean; articleId?: string; slug?: string; error?: string }> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) {
    return { ok: false, error: 'Supabase غير متصل في هذه البيئة؛ بقيت المادة محفوظة ضمن سجل الاستوديو فقط.' };
  }
  try {
    const hdrs = dbHeaders(env, vaultAuth);
    // Lookup category id by slug
    const catRes = await fetch(
      `${cfg.url}/rest/v1/categories?slug=eq.${encodeURIComponent(item.categorySlug)}&select=id&limit=1`,
      { method: 'GET', headers: hdrs }
    );
    const catRows = catRes.ok ? ((await catRes.json()) as Array<{ id?: string }>) : [];
    const categoryId = catRows?.[0]?.id ?? null;

    const slug = item.savedSlug || slugifyArabicTitle(item.title);
    const status = publishNow ? 'published' : 'draft';
    const payload = {
      title: item.title,
      slug,
      subtitle: item.subtitle || null,
      excerpt: item.summary.slice(0, 320),
      kind: item.domain === 'studies' ? 'study' : item.domain === 'investigations' ? 'investigation' : 'article',
      status,
      category_id: categoryId,
      cover_image_url: item.coverBlueprint?.savedCoverUrl || item.imageUrl || null,
      reading_time_minutes: Math.max(2, Math.round(item.wordCount / 180)),
      body_blocks: item.blocks.map((b, i) => ({
        id: `studio-blk-${i}`,
        block_order: i,
        block_type: b.block_type,
        content: {
          title: b.title,
          text: b.text,
          items: b.items,
          url: b.url,
          alt: b.alt,
          caption: b.caption,
        },
      })),
      ...(publishNow ? { published_at: new Date().toISOString() } : {}),
    };

    const res = await fetch(`${cfg.url}/rest/v1/articles`, {
      method: 'POST',
      headers: { ...hdrs, Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, error: `تعذّر الحفظ في قاعدة البيانات (HTTP ${res.status}): ${txt.slice(0, 140)}` };
    }
    const created = (await res.json()) as Array<{ id?: string; slug?: string }>;
    return {
      ok: true,
      articleId: created?.[0]?.id,
      slug: created?.[0]?.slug || slug,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'تعذّر حفظ المسودة.' };
  }
}

export async function generateSingleBatchItem(params: {
  env: StudioEnv;
  vaultAuth?: VaultAuthContext;
  batchId: string;
  itemId: string;
  regenerate?: boolean;
}): Promise<EditorialStudioBatch | null> {
  const batches = await readStudioBatches(params.env, params.vaultAuth);
  const bIdx = batches.findIndex((b) => b.id === params.batchId);
  if (bIdx === -1) return null;
  const batch = batches[bIdx];
  const iIdx = batch.items.findIndex((it) => it.id === params.itemId);
  if (iIdx === -1) return null;

  const settings = await readStudioSettings(params.env, params.vaultAuth);
  const archive = await fetchMagazineArchiveForDedup(params.env, params.vaultAuth);
  const item = { ...batch.items[iIdx] };

  if (item.status === 'excluded') return batch;

  item.status = 'generating';
  item.error = undefined;
  item.updatedAt = new Date().toISOString();
  batch.items[iIdx] = item;
  await writeStudioBatches(params.env, batches, params.vaultAuth);

  try {
    const { chain } = await resolveCredentialChain(params.env, params.vaultAuth);
    const cred = chain.find((c) => c.apiKey?.trim());
    if (!cred) {
      throw new Error('لا يوجد مفتاح Gemini/OpenRouter مفعّل على الخادم لتوليد المقالات. أضف المفتاح في إعدادات الذكاء الاصطناعي.');
    }

    const domainMeta = getDomainMeta(item.domain);
    const raw = await runAiCompletion({
      provider: cred.provider,
      model: cred.model,
      apiKey: cred.apiKey,
      systemInstruction:
        `أنت كاتب ومحرر أول في مجلة المساحة (ALMASAHA). النبرة التحريرية: ${settings.editorialVoice}. ` +
        `الجمهور المستهدف: ${settings.targetAudience}. أسلوب الكتابة: ${settings.writingStyle}. ` +
        'قواعد صارمة: لا تكرر قوالب المقدمة والخاتمة. فرّق بين الحقائق والآراء. لا تختلق مراجع أو روابط URL وهمية (اترك url فارغاً "" إن لم تكن متأكداً 100%). ' +
        'أعد JSON صالحاً فقط بالشكل: ' +
        '{"title":"...","subtitle":"...","summary":"...","blocks":[{"block_type":"paragraph|heading|quote","text":"...","title":"..."}],"sources":[{"source_name":"...","title":"...","url":""}],"imageKeywords":["..."]}',
      prompt:
        `اكتب مادة تحريرية عميقة ومختلفة في مجال «${domainMeta.labelAr}».\n` +
        `الموضوع المقترح: ${item.plannedTopic}\n` +
        `زاوية المعالجة: ${item.angleNote}\n` +
        `الحد الأدنى المطلوب للكلمات: ${item.targetWordCount} كلمة على الأقل.\n` +
        (params.regenerate ? 'أعد كتابتها بعنوان ومدخل تحريري جديدين مختلفين عن الصياغة السابقة.' : ''),
      taskMode: 'editor_long',
      timeoutMsOverride: 75_000,
    });

    const parsed = extractJsonObject(raw);
    if (!parsed || !parsed.title || !Array.isArray(parsed.blocks)) {
      throw new Error('لم يُرجع النموذج هيكلاً تحريرياً صالحاً (JSON غير مكتمل).');
    }

    const blocks: EditorialStudioBatchItem['blocks'] = (
      parsed.blocks as Array<Record<string, unknown>>
    )
      .map((b) => {
        const block_type: EditorialStudioBatchItem['blocks'][number]['block_type'] =
          b.block_type === 'heading' || b.block_type === 'quote' || b.block_type === 'list'
            ? b.block_type
            : 'paragraph';
        return {
          block_type,
          title: typeof b.title === 'string' ? b.title.trim() : undefined,
          text: typeof b.text === 'string' ? b.text.trim() : undefined,
          items: Array.isArray(b.items) ? b.items.map(String) : undefined,
        };
      })
      .filter((b) => b.text || b.title || (b.items && b.items.length > 0));

    const sources = Array.isArray(parsed.sources)
      ? (parsed.sources as Array<Record<string, unknown>>)
          .map((s) => ({
            source_name: String(s.source_name || '').trim(),
            title: String(s.title || '').trim(),
            url: typeof s.url === 'string' && /^https?:\/\//i.test(s.url.trim()) ? s.url.trim() : '',
          }))
          .filter((s) => s.title || s.source_name)
      : [];

    const wordCount = countArabicWords(blocks);
    const title = String(parsed.title).trim().slice(0, 180);
    const subtitle = String(parsed.subtitle || '').trim().slice(0, 260);
    const summary = String(parsed.summary || '').trim().slice(0, 420);

    // Re-check semantic dedup against archive excluding self
    const dedup = checkTopicAgainstArchive(
      { title, summary },
      archive.filter((a) => a.id !== item.id && a.id !== item.savedArticleId),
      settings.publishPolicy.blockIfDuplicateScoreAbove
    );

    const issues: string[] = [];
    if (wordCount < Math.round(item.targetWordCount * 0.7)) {
      issues.push(`عدد الكلمات (${wordCount}) أقل من الحد المطلوب (${item.targetWordCount}).`);
    }
    if (dedup.isDuplicate) {
      issues.push(`تشابه مرتفع مع مادة موجودة (${dedup.highestScore}%).`);
    }
    if (settings.citationStrictness === 'strict' && sources.length === 0) {
      issues.push('لا توجد مصادر موثّقة مرفقة بهذه المادة.');
    }

    item.title = title;
    item.subtitle = subtitle;
    item.summary = summary;
    item.blocks = blocks;
    item.sources = sources;
    item.wordCount = wordCount;
    item.duplicateCheck = dedup;
    item.qualityCheck = {
      passed: issues.length === 0,
      issues,
      checkedAt: new Date().toISOString(),
    };

    // Automatic global image search (NO Pexels/Unsplash, NO magazine archive)
    if (settings.autoSearchImages) {
      item.status = 'searching_media';
      try {
        const mediaRes = await runGlobalImageSearch(
          {
            title,
            content: summary,
            keywords: Array.isArray(parsed.imageKeywords) ? parsed.imageKeywords.map(String) : [],
            contentType: item.domain === 'studies' ? 'study' : item.domain === 'history' ? 'history' : item.domain === 'science' ? 'science' : 'article',
            mode: 'cover',
            orientation: 'landscape',
            sortBy: 'highest_quality',
            limit: 4,
          },
          params.env
        );
        if (mediaRes.results.length > 0) {
          const best = mediaRes.results[0];
          item.imageCandidate = best;
          item.imageUrl = best.url;
          item.imageRightsStatus = best.rightsCategory;
          item.imageNeedsAiGeneration = false;
        } else {
          item.imageCandidate = null;
          item.imageNeedsAiGeneration = settings.suggestAiImageIfNoMatch;
        }
      } catch {
        item.imageNeedsAiGeneration = settings.suggestAiImageIfNoMatch;
      }
    }

    if (settings.prepareCoverBlueprint) {
      item.coverBlueprint = {
        title,
        subtitle,
        categoryLabel: domainMeta.labelAr,
        imageUrl: item.imageUrl,
        templateHint: item.index % 2 === 0 ? 'broadsheet_right' : 'split_framed',
        savedCoverUrl: item.coverBlueprint?.savedCoverUrl,
      };
    }

    // Enforce safe publish policy (draft by default!)
    const gate = evaluatePublishGates(item, settings);
    const saveRes = await saveBatchItemDraftToSupabase(params.env, item, gate.allowed, params.vaultAuth);
    if (saveRes.ok && saveRes.articleId) {
      item.savedArticleId = saveRes.articleId;
      item.savedSlug = saveRes.slug;
      item.status = gate.allowed ? 'published' : 'saved_to_db';
      batch.logs.unshift({
        at: new Date().toISOString(),
        level: 'info',
        message: `${gate.allowed ? 'تم نشر' : 'تم حفظ مسودة'} «${item.title}» (${item.wordCount} كلمة).`,
      });
    } else {
      item.status = 'ready_draft';
      if (saveRes.error) {
        batch.logs.unshift({
          at: new Date().toISOString(),
          level: 'warn',
          message: `أُنتجت «${item.title}» محلياً في الاستوديو: ${saveRes.error}`,
        });
      }
    }
  } catch (err) {
    item.status = 'failed';
    item.error = err instanceof Error ? err.message : 'فشل إنتاج المادة.';
    batch.logs.unshift({
      at: new Date().toISOString(),
      level: 'error',
      message: `فشلت المادة #${item.index} (${item.plannedTopic}): ${item.error}`,
    });
  }

  item.updatedAt = new Date().toISOString();
  batch.items[iIdx] = item;
  recalcBatchCounters(batch);
  batches[bIdx] = batch;
  await writeStudioBatches(params.env, batches, params.vaultAuth);
  return batch;
}

function recalcBatchCounters(batch: EditorialStudioBatch): void {
  const active = batch.items.filter((i) => i.status !== 'excluded');
  batch.completedCount = active.filter((i) => i.status === 'ready_draft' || i.status === 'saved_to_db' || i.status === 'published').length;
  batch.savedCount = active.filter((i) => i.status === 'saved_to_db' || i.status === 'published').length;
  batch.failedCount = active.filter((i) => i.status === 'failed').length;
  batch.updatedAt = new Date().toISOString();
  if (batch.completedCount + batch.failedCount >= active.length) {
    batch.status =
      batch.failedCount === 0
        ? 'completed'
        : batch.completedCount > 0
        ? 'partial_failed'
        : 'failed';
  }
}

export async function runBatchProduction(params: {
  env: StudioEnv;
  vaultAuth?: VaultAuthContext;
  batchId: string;
}): Promise<{ ok: boolean; batch?: EditorialStudioBatch; error?: string }> {
  if (isEditorialStudioLocked()) {
    return { ok: false, error: 'توجد عملية إنتاج تحريري أخرى قيد التشغيل حالياً.' };
  }
  studioRunLockSince = Date.now();
  try {
    const batches = await readStudioBatches(params.env, params.vaultAuth);
    const batch = batches.find((b) => b.id === params.batchId);
    if (!batch) return { ok: false, error: 'الدفعة غير موجودة.' };

    batch.status = 'running';
    batch.updatedAt = new Date().toISOString();
    await writeStudioBatches(params.env, batches, params.vaultAuth);

    const pendingIds = batch.items
      .filter((i) => i.status === 'planned' || i.status === 'failed')
      .map((i) => i.id);

    for (const id of pendingIds) {
      await generateSingleBatchItem({
        env: params.env,
        vaultAuth: params.vaultAuth,
        batchId: params.batchId,
        itemId: id,
      });
    }

    const updatedBatches = await readStudioBatches(params.env, params.vaultAuth);
    const finalBatch = updatedBatches.find((b) => b.id === params.batchId);
    return { ok: true, batch: finalBatch };
  } finally {
    studioRunLockSince = 0;
  }
}

export async function runDueEditorialSchedules(env: StudioEnv): Promise<number> {
  if (isEditorialStudioLocked()) return 0;
  const schedules = await readStudioSchedules(env);
  const now = new Date();
  let executed = 0;

  for (const sched of schedules) {
    if (!sched.enabled) continue;
    const lastMs = sched.lastRunAt ? Date.parse(sched.lastRunAt) : 0;
    const elapsedMin = lastMs ? (now.getTime() - lastMs) / 60_000 : Infinity;

    let isDue = false;
    if (sched.cadence === 'continuous') {
      isDue = elapsedMin >= Math.max(15, sched.intervalMinutes || 60);
    } else if (sched.cadence === 'daily') {
      isDue = elapsedMin >= 23 * 60;
    } else if (sched.cadence === 'weekly') {
      isDue = elapsedMin >= 7 * 24 * 60 - 60;
    } else if (sched.cadence === 'monthly') {
      isDue = elapsedMin >= 29 * 24 * 60;
    }

    if (!isDue) continue;
    executed += 1;

    try {
      const batch = await planEditorialBatch({
        env,
        requestText: sched.promptTemplate || `دفعة مجدولة تلقائياً: ${sched.name}`,
        count: Math.min(sched.countPerRun, sched.dailyCap),
        domains: sched.domains,
        minWordCount: sched.minWordCount,
        mode: 'scheduled',
        scheduleId: sched.id,
        createdBy: 'scheduler',
      });
      const res = await runBatchProduction({ env, batchId: batch.id });
      sched.lastRunAt = now.toISOString();
      sched.lastRunStatus = res.batch?.status === 'completed' ? 'ok' : res.batch?.completedCount ? 'partial' : 'error';
      sched.lastRunSummary = `أُنتجت ${res.batch?.completedCount ?? 0} من ${batch.totalRequested} مادة.`;
      sched.totalProduced += res.batch?.completedCount ?? 0;
    } catch (err) {
      sched.lastRunAt = now.toISOString();
      sched.lastRunStatus = 'error';
      const msg = err instanceof Error ? err.message : 'فشل التشغيل المجدول.';
      sched.errors = [{ at: now.toISOString(), message: msg }, ...(sched.errors || [])].slice(0, 20);
    }
    sched.updatedAt = now.toISOString();
  }

  if (executed > 0) {
    await writeStudioSchedules(env, schedules);
  }
  return executed;
}
