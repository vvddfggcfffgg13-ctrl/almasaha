/**
 * Independent Browser-Side Draft Storage for ALMASAHA AI Editorial Production Studio.
 *
 * Uses IndexedDB as the primary persistent store (zero dependency on Supabase `articles`
 * table and zero schema changes). Holds COMPLETE articles (title, subtitle, summary,
 * full body blocks, plain text, categories, keywords, sources, image metadata,
 * cover blueprints, status, timestamps, and revision history).
 *
 * Also supports versioned JSON export/import backups and provides an in-memory
 * fallback solely for non-browser environments (Node/SSR/automated tests).
 */

import { parseJsonSafely } from './safeJson.ts';
import type {
  DuplicateCheckResult,
  EditorialStudioBatch,
  EditorialStudioBatchItem,
  EditorialStudioDomain,
  GlobalImageCandidate,
  MediaRightsCategory,
} from './mediaStudioTypes.ts';

export const DRAFT_DB_NAME = 'almasaha_editorial_studio_db';
export const DRAFT_DB_VERSION = 1;
export const DRAFT_STORE_NAME = 'drafts';
export const STUDIO_PREFS_STORAGE_KEY = 'almasaha_editorial_studio_prefs_v1';

export type IndependentDraftStatus = 'draft_saved' | 'incomplete_draft' | 'failed';

export interface EditorialDraftVersion {
  savedAt: string;
  reason: 'generated' | 'expanded' | 'edited' | 'regenerated' | 'imported';
  title: string;
  summary: string;
  blocks: EditorialStudioBatchItem['blocks'];
  wordCount: number;
}

export interface IndependentEditorialDraft {
  id: string;
  batchId: string;
  itemIndex: number;
  domain: EditorialStudioDomain;
  categorySlug: string;
  plannedTopic: string;
  angleNote: string;
  title: string;
  subtitle: string;
  summary: string;
  blocks: EditorialStudioBatchItem['blocks'];
  plainText: string;
  wordCount: number;
  targetWordCount: number;
  meetsWordTarget: boolean;
  keywords: string[];
  seoTitle?: string;
  seoDescription?: string;
  sources: EditorialStudioBatchItem['sources'];
  imageUrl?: string;
  imageRightsStatus?: MediaRightsCategory;
  imageNeedsAiGeneration?: boolean;
  imageCandidate?: GlobalImageCandidate | null;
  coverBlueprint?: EditorialStudioBatchItem['coverBlueprint'];
  duplicateCheck?: DuplicateCheckResult;
  qualityCheck?: EditorialStudioBatchItem['qualityCheck'];
  status: IndependentDraftStatus;
  handoffStatus?: 'producing' | 'ready' | 'transferring' | 'transferred' | 'retry_pending';
  handoffError?: string;
  handoffAttempts?: number;
  lastHandoffAt?: string;
  linkedArticleId?: string;
  linkedSlug?: string;
  error?: string;
  versions: EditorialDraftVersion[];
  createdAt: string;
  updatedAt: string;
  lastSavedAt: string;
}

export interface DraftBackupPayload {
  app: 'ALMASAHA_EDITORIAL_STUDIO';
  version: 1;
  exportedAt: string;
  draftCount: number;
  drafts: IndependentEditorialDraft[];
}

export interface StudioUiPrefs {
  selectedBatchId?: string | null;
  lastTab?: 'compose' | 'batches' | 'drafts' | 'schedules' | 'settings';
}

export function countDraftWords(blocks: EditorialStudioBatchItem['blocks']): number {
  const joined = (blocks || [])
    .map((b) => [b.title || '', b.text || '', (b.items || []).join(' ')].join(' '))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!joined) return 0;
  return joined.split(' ').filter((w) => w.length >= 2).length;
}

export function blocksToPlainText(blocks: EditorialStudioBatchItem['blocks']): string {
  return (blocks || [])
    .map((b) => {
      if (b.block_type === 'heading') return `## ${b.title || b.text || ''}`.trim();
      if (b.block_type === 'quote') return `> ${b.text || ''}`.trim();
      if (b.block_type === 'list' && b.items?.length) {
        return b.items.map((it) => `- ${it}`).join('\n');
      }
      return (b.text || b.title || '').trim();
    })
    .filter(Boolean)
    .join('\n\n');
}

export function plainTextToBlocks(text: string): EditorialStudioBatchItem['blocks'] {
  const chunks = String(text || '')
    .split(/\n{2,}/)
    .map((c) => c.trim())
    .filter(Boolean);
  const out: EditorialStudioBatchItem['blocks'] = [];
  for (const chunk of chunks) {
    if (chunk.startsWith('## ')) {
      out.push({ block_type: 'heading', title: chunk.replace(/^##\s+/, '').trim() });
    } else if (chunk.startsWith('> ')) {
      out.push({ block_type: 'quote', text: chunk.replace(/^>\s+/, '').trim() });
    } else if (chunk.split('\n').every((l) => l.trim().startsWith('- '))) {
      out.push({
        block_type: 'list',
        items: chunk
          .split('\n')
          .map((l) => l.replace(/^\s*-\s+/, '').trim())
          .filter(Boolean),
      });
    } else {
      out.push({ block_type: 'paragraph', text: chunk });
    }
  }
  return out;
}

export function batchItemToDraft(
  batchId: string,
  item: EditorialStudioBatchItem,
  existing?: IndependentEditorialDraft | null,
  versionReason: EditorialDraftVersion['reason'] = 'generated'
): IndependentEditorialDraft {
  const now = new Date().toISOString();
  const wordCount = countDraftWords(item.blocks || []);
  const targetWordCount = Math.max(100, Number(item.targetWordCount) || 1000);
  const meetsWordTarget = wordCount >= targetWordCount;
  const hasContent = (item.blocks || []).length > 0 && wordCount > 0;

  let status: IndependentDraftStatus = 'draft_saved';
  if (item.status === 'failed' && !hasContent) {
    status = 'failed';
  } else if (!meetsWordTarget) {
    status = 'incomplete_draft';
  }

  const prevVersions = existing?.versions ? [...existing.versions] : [];
  if (
    hasContent &&
    (prevVersions.length === 0 ||
      prevVersions[0].wordCount !== wordCount ||
      prevVersions[0].title !== item.title)
  ) {
    prevVersions.unshift({
      savedAt: now,
      reason: versionReason,
      title: item.title || item.plannedTopic,
      summary: item.summary || '',
      blocks: (item.blocks || []).map((b) => ({
        ...b,
        items: b.items ? [...b.items] : undefined,
      })),
      wordCount,
    });
  }

  return {
    id: item.id,
    batchId,
    itemIndex: item.index,
    domain: item.domain,
    categorySlug: item.categorySlug,
    plannedTopic: item.plannedTopic,
    angleNote: item.angleNote,
    title: item.title || item.plannedTopic,
    subtitle: item.subtitle || '',
    summary: item.summary || '',
    blocks: (item.blocks || []).map((b) => ({
      ...b,
      items: b.items ? [...b.items] : undefined,
    })),
    plainText: blocksToPlainText(item.blocks || []),
    wordCount,
    targetWordCount,
    meetsWordTarget,
    keywords: existing?.keywords || [],
    seoTitle: existing?.seoTitle,
    seoDescription: existing?.seoDescription,
    sources: (item.sources || []).map((s) => ({ ...s })),
    imageUrl: item.imageUrl || existing?.imageUrl,
    imageRightsStatus: item.imageRightsStatus || existing?.imageRightsStatus,
    imageNeedsAiGeneration: item.imageNeedsAiGeneration ?? existing?.imageNeedsAiGeneration,
    imageCandidate: item.imageCandidate ?? existing?.imageCandidate ?? null,
    coverBlueprint: item.coverBlueprint || existing?.coverBlueprint,
    duplicateCheck: item.duplicateCheck || existing?.duplicateCheck,
    qualityCheck: item.qualityCheck || existing?.qualityCheck,
    status,
    handoffStatus: item.handoffStatus || existing?.handoffStatus || (meetsWordTarget ? 'ready' : 'producing'),
    handoffError: item.handoffError ?? existing?.handoffError,
    handoffAttempts: item.handoffAttempts ?? existing?.handoffAttempts ?? 0,
    lastHandoffAt: item.lastHandoffAt ?? existing?.lastHandoffAt,
    linkedArticleId: item.linkedArticleId || existing?.linkedArticleId,
    linkedSlug: item.linkedSlug || existing?.linkedSlug,
    error: item.error,
    versions: prevVersions.slice(0, 10),
    createdAt: existing?.createdAt || item.createdAt || now,
    updatedAt: now,
    lastSavedAt: now,
  };
}

// Memory fallback for non-browser runtimes (Node tests/SSR)
const memoryDraftMap = new Map<string, IndependentEditorialDraft>();

function hasIndexedDb(): boolean {
  return typeof globalThis !== 'undefined' && typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null;
}

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = globalThis.indexedDB.open(DRAFT_DB_NAME, DRAFT_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DRAFT_STORE_NAME)) {
        const store = db.createObjectStore(DRAFT_STORE_NAME, { keyPath: 'id' });
        store.createIndex('batchId', 'batchId', { unique: false });
        store.createIndex('status', 'status', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('تعذّر فتح قاعدة تخزين المسودات المحلية (IndexedDB).'));
  });
}

export async function saveDraft(draft: IndependentEditorialDraft): Promise<IndependentEditorialDraft> {
  const now = new Date().toISOString();
  const wordCount = countDraftWords(draft.blocks || []);
  const normalized: IndependentEditorialDraft = {
    ...draft,
    wordCount,
    plainText: blocksToPlainText(draft.blocks || []),
    meetsWordTarget: wordCount >= Math.max(100, draft.targetWordCount || 1000),
    status:
      draft.blocks.length === 0 && draft.status === 'failed'
        ? 'failed'
        : wordCount >= Math.max(100, draft.targetWordCount || 1000)
        ? 'draft_saved'
        : 'incomplete_draft',
    updatedAt: now,
    lastSavedAt: now,
  };

  if (!hasIndexedDb()) {
    memoryDraftMap.set(normalized.id, structuredClone(normalized));
    return normalized;
  }

  const db = await openDraftDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(DRAFT_STORE_NAME);
      store.put(normalized);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('تعذّر حفظ المسودة في IndexedDB.'));
      tx.onabort = () => reject(tx.error || new Error('تم إلغاء عملية حفظ المسودة.'));
    });
    return normalized;
  } finally {
    db.close();
  }
}

export async function getDraft(id: string): Promise<IndependentEditorialDraft | null> {
  if (!hasIndexedDb()) {
    const hit = memoryDraftMap.get(id);
    return hit ? structuredClone(hit) : null;
  }
  const db = await openDraftDb();
  try {
    return await new Promise<IndependentEditorialDraft | null>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readonly');
      const req = tx.objectStore(DRAFT_STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as IndependentEditorialDraft) || null);
      req.onerror = () => reject(req.error || new Error('تعذّرت قراءة المسودة.'));
    });
  } finally {
    db.close();
  }
}

export async function getAllDrafts(): Promise<IndependentEditorialDraft[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryDraftMap.values())
      .map((d) => structuredClone(d))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  const db = await openDraftDb();
  try {
    const items = await new Promise<IndependentEditorialDraft[]>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readonly');
      const req = tx.objectStore(DRAFT_STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as IndependentEditorialDraft[]) || []);
      req.onerror = () => reject(req.error || new Error('تعذّر تحميل المسودات المحفوظة.'));
    });
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } finally {
    db.close();
  }
}

export async function getDraftsByBatch(batchId: string): Promise<IndependentEditorialDraft[]> {
  const all = await getAllDrafts();
  return all.filter((d) => d.batchId === batchId);
}

export async function deleteDraft(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryDraftMap.delete(id);
    return;
  }
  const db = await openDraftDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
      tx.objectStore(DRAFT_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('تعذّر حذف المسودة.'));
    });
  } finally {
    db.close();
  }
}

export async function updateDraft(
  id: string,
  patch: Partial<IndependentEditorialDraft>,
  reason: EditorialDraftVersion['reason'] = 'edited'
): Promise<IndependentEditorialDraft> {
  const existing = await getDraft(id);
  if (!existing) {
    throw new Error('المسودة المطلوبة غير موجودة في التخزين المحلي.');
  }
  const nextBlocks = patch.blocks ?? existing.blocks;
  const wordCount = countDraftWords(nextBlocks);
  const now = new Date().toISOString();
  const versions = [...(existing.versions || [])];
  if (
    wordCount > 0 &&
    (reason === 'edited' || reason === 'expanded' || reason === 'regenerated')
  ) {
    versions.unshift({
      savedAt: now,
      reason,
      title: patch.title ?? existing.title,
      summary: patch.summary ?? existing.summary,
      blocks: nextBlocks.map((b) => ({ ...b, items: b.items ? [...b.items] : undefined })),
      wordCount,
    });
  }
  return saveDraft({
    ...existing,
    ...patch,
    blocks: nextBlocks,
    versions: versions.slice(0, 10),
  });
}

/**
 * Saves every generated article from a batch independently.
 * Failure on one item NEVER stops or deletes already-saved drafts.
 */
export async function syncBatchDraftsToStore(
  batch: EditorialStudioBatch,
  versionReason: EditorialDraftVersion['reason'] = 'generated'
): Promise<{
  savedIds: string[];
  failedItems: Array<{ id: string; error: string }>;
  drafts: IndependentEditorialDraft[];
}> {
  const savedIds: string[] = [];
  const failedItems: Array<{ id: string; error: string }> = [];
  const drafts: IndependentEditorialDraft[] = [];

  for (const item of batch.items || []) {
    if (item.status === 'excluded') continue;
    const hasBody = Array.isArray(item.blocks) && item.blocks.length > 0 && countDraftWords(item.blocks) > 0;
    if (!hasBody && item.status === 'planned') continue;
    try {
      const existing = await getDraft(item.id);
      const draft = batchItemToDraft(batch.id, item, existing, versionReason);
      const saved = await saveDraft(draft);
      savedIds.push(saved.id);
      drafts.push(saved);
    } catch (err) {
      failedItems.push({
        id: item.id,
        error: err instanceof Error ? err.message : 'تعذّر حفظ المسودة في التخزين المستقل.',
      });
    }
  }

  return { savedIds, failedItems, drafts };
}

export function buildDraftBackupJson(drafts: IndependentEditorialDraft[]): string {
  const payload: DraftBackupPayload = {
    app: 'ALMASAHA_EDITORIAL_STUDIO',
    version: 1,
    exportedAt: new Date().toISOString(),
    draftCount: drafts.length,
    drafts,
  };
  return JSON.stringify(payload, null, 2);
}

export async function exportAllDraftsBackup(): Promise<{ json: string; count: number }> {
  const drafts = await getAllDrafts();
  return {
    json: buildDraftBackupJson(drafts),
    count: drafts.length,
  };
}

export async function importDraftsBackup(rawJson: string): Promise<{
  ok: boolean;
  imported: number;
  updated: number;
  skipped: number;
  error?: string;
}> {
  const parsed = parseJsonSafely<Partial<DraftBackupPayload> & Partial<IndependentEditorialDraft>>(rawJson);
  if (!parsed.ok || !parsed.data || typeof parsed.data !== 'object') {
    return {
      ok: false,
      imported: 0,
      updated: 0,
      skipped: 0,
      error: parsed.error || 'ملف النسخة الاحتياطية غير صالح.',
    };
  }

  const rawList: unknown[] = Array.isArray(parsed.data.drafts)
    ? parsed.data.drafts
    : parsed.data.title && Array.isArray(parsed.data.blocks)
    ? [parsed.data]
    : [];

  if (rawList.length === 0) {
    return {
      ok: false,
      imported: 0,
      updated: 0,
      skipped: 0,
      error: 'لا توجد مسودات صالحة داخل ملف JSON المستورد.',
    };
  }

  let imported = 0;
  let updated = 0;
  let skipped = 0;

  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') {
      skipped += 1;
      continue;
    }
    const r = raw as Partial<IndependentEditorialDraft>;
    if (!r.title || !Array.isArray(r.blocks)) {
      skipped += 1;
      continue;
    }
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `draft_imp_${Date.now()}_${imported}`;
    const existing = await getDraft(id);
    const wordCount = countDraftWords(r.blocks);
    const targetWordCount = Math.max(100, Number(r.targetWordCount) || 1000);
    const now = new Date().toISOString();

    await saveDraft({
      id,
      batchId: typeof r.batchId === 'string' ? r.batchId : 'imported',
      itemIndex: typeof r.itemIndex === 'number' ? r.itemIndex : 1,
      domain: (r.domain as EditorialStudioDomain) || 'culture',
      categorySlug: typeof r.categorySlug === 'string' ? r.categorySlug : 'culture',
      plannedTopic: typeof r.plannedTopic === 'string' ? r.plannedTopic : r.title,
      angleNote: typeof r.angleNote === 'string' ? r.angleNote : '',
      title: String(r.title).trim(),
      subtitle: typeof r.subtitle === 'string' ? r.subtitle : '',
      summary: typeof r.summary === 'string' ? r.summary : '',
      blocks: r.blocks,
      plainText: blocksToPlainText(r.blocks),
      wordCount,
      targetWordCount,
      meetsWordTarget: wordCount >= targetWordCount,
      keywords: Array.isArray(r.keywords) ? r.keywords.map(String) : [],
      seoTitle: typeof r.seoTitle === 'string' ? r.seoTitle : undefined,
      seoDescription: typeof r.seoDescription === 'string' ? r.seoDescription : undefined,
      sources: Array.isArray(r.sources) ? r.sources : [],
      imageUrl: typeof r.imageUrl === 'string' ? r.imageUrl : undefined,
      imageRightsStatus: r.imageRightsStatus,
      imageNeedsAiGeneration: r.imageNeedsAiGeneration,
      imageCandidate: r.imageCandidate ?? null,
      coverBlueprint: r.coverBlueprint,
      duplicateCheck: r.duplicateCheck,
      qualityCheck: r.qualityCheck,
      status: wordCount >= targetWordCount ? 'draft_saved' : 'incomplete_draft',
      handoffStatus: r.handoffStatus,
      handoffError: typeof r.handoffError === 'string' ? r.handoffError : undefined,
      handoffAttempts: typeof r.handoffAttempts === 'number' ? r.handoffAttempts : 0,
      lastHandoffAt: typeof r.lastHandoffAt === 'string' ? r.lastHandoffAt : undefined,
      linkedArticleId: typeof r.linkedArticleId === 'string' ? r.linkedArticleId : undefined,
      linkedSlug: typeof r.linkedSlug === 'string' ? r.linkedSlug : undefined,
      versions: Array.isArray(r.versions) ? r.versions.slice(0, 10) : [],
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
      updatedAt: now,
      lastSavedAt: now,
    });

    if (existing) updated += 1;
    else imported += 1;
  }

  return { ok: true, imported, updated, skipped };
}

export function readStudioUiPrefs(): StudioUiPrefs {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) return {};
    const raw = globalThis.localStorage.getItem(STUDIO_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = parseJsonSafely<StudioUiPrefs>(raw);
    return parsed.ok && parsed.data ? parsed.data : {};
  } catch {
    return {};
  }
}

export function writeStudioUiPrefs(prefs: StudioUiPrefs): void {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) return;
    globalThis.localStorage.setItem(STUDIO_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors for non-critical UI prefs
  }
}
