import { inferPoetrySpecialty, resolvePoemPoetName, type PoetrySpecialty } from './poetryConfig';
import type { Article, ArticleStatus, ContentKind } from '../types/database';

export type ImportBatchId = 'b1' | 'b2' | 'b3' | 'b4' | 'poetry25' | 'poetry100';

export interface ImportBatchDefinition {
  id: ImportBatchId;
  slugPrefix: string;
  expectedCount: number;
  label: string;
  targetTab: 'articles' | 'poems';
}

export const IMPORT_BATCH_DEFINITIONS: readonly ImportBatchDefinition[] = [
  {
    id: 'b1',
    slugPrefix: 'almasaha-b01-',
    expectedCount: 16,
    label: 'استيراد دفعة المسودات (16)',
    targetTab: 'articles',
  },
  {
    id: 'b2',
    slugPrefix: 'almasaha-b02-',
    expectedCount: 3,
    label: 'استيراد الدفعة 2 (3 مطوّلة)',
    targetTab: 'articles',
  },
  {
    id: 'b3',
    slugPrefix: 'almasaha-b03-',
    expectedCount: 12,
    label: 'استيراد ملف الشخصيات (12)',
    targetTab: 'articles',
  },
  {
    id: 'b4',
    slugPrefix: 'almasaha-b04-',
    expectedCount: 12,
    label: 'استيراد الدفعة 4 (12 مطوّلة)',
    targetTab: 'articles',
  },
  {
    id: 'poetry25',
    slugPrefix: 'almasaha-pc01-',
    expectedCount: 25,
    label: 'استيراد المجموعة الشعرية (25 قصيدة)',
    targetTab: 'articles',
  },
  {
    id: 'poetry100',
    slugPrefix: 'almasaha-pl01-',
    expectedCount: 100,
    label: 'استيراد المكتبة الشعرية (100 قصيدة)',
    targetTab: 'poems',
  },
] as const;

export const COMPLETED_IMPORT_BATCHES_STORAGE_KEY = 'almasaha-completed-import-batches-v1';
const SMART_EDITOR_IDS_STORAGE_KEY = 'almasaha-smart-editor-ids-v1';
const SMART_EDITOR_KEYWORDS_MARKER = '— الكلمات المفتاحية:';

export function readCompletedImportBatches(): Set<ImportBatchId> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(COMPLETED_IMPORT_BATCHES_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    const validIds = new Set<string>(IMPORT_BATCH_DEFINITIONS.map((b) => b.id));
    return new Set(parsed.filter((id): id is ImportBatchId => typeof id === 'string' && validIds.has(id)));
  } catch {
    return new Set();
  }
}

export function writeCompletedImportBatches(ids: Set<ImportBatchId>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMPLETED_IMPORT_BATCHES_STORAGE_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // Ignore storage quota errors
  }
}

export function readLocalSmartEditorIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SMART_EDITOR_IDS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0));
  } catch {
    return new Set();
  }
}

export function rememberSmartEditorArticleId(articleId: string): void {
  if (typeof window === 'undefined' || !articleId) return;
  try {
    const next = readLocalSmartEditorIds();
    next.add(articleId);
    window.localStorage.setItem(SMART_EDITOR_IDS_STORAGE_KEY, JSON.stringify(Array.from(next)));
  } catch {
    // Ignore storage quota errors
  }
}

export function isImportedBatchSlug(slug?: string | null): boolean {
  if (!slug) return false;
  const normalized = slug.trim().toLowerCase();
  return IMPORT_BATCH_DEFINITIONS.some((batch) => normalized.startsWith(batch.slugPrefix));
}

export function getImportBatchStatus(
  batchId: ImportBatchId,
  articles: Article[],
  completedBatches: Set<ImportBatchId>
): { importedCount: number; expectedCount: number; isComplete: boolean } {
  const def = IMPORT_BATCH_DEFINITIONS.find((b) => b.id === batchId);
  if (!def) return { importedCount: 0, expectedCount: 0, isComplete: true };
  const importedCount = articles.reduce((count, article) => {
    const slug = (article.slug ?? '').trim().toLowerCase();
    return slug.startsWith(def.slugPrefix) ? count + 1 : count;
  }, 0);
  const isComplete = importedCount >= def.expectedCount || completedBatches.has(batchId);
  return {
    importedCount,
    expectedCount: def.expectedCount,
    isComplete,
  };
}

export type ContentCreationSource = 'smart_editor' | 'manual' | 'imported';

export function detectContentSource(
  article: Article,
  smartEditorIds: Set<string>
): ContentCreationSource {
  if (smartEditorIds.has(article.id)) return 'smart_editor';
  if (article.seo_description?.includes(SMART_EDITOR_KEYWORDS_MARKER)) {
    return 'smart_editor';
  }
  if (isImportedBatchSlug(article.slug)) {
    return 'imported';
  }
  return 'manual';
}

export function contentSourceLabel(source: ContentCreationSource): string {
  switch (source) {
    case 'smart_editor':
      return 'المحرر الذكي';
    case 'imported':
      return 'دفعة مستوردة';
    default:
      return 'إنشاء يدوي';
  }
}

export function extractArticleKeywords(article: Article): string[] {
  const desc = article.seo_description ?? '';
  const idx = desc.indexOf(SMART_EDITOR_KEYWORDS_MARKER);
  if (idx === -1) return [];
  const raw = desc
    .slice(idx + SMART_EDITOR_KEYWORDS_MARKER.length)
    .replace(/\s*\[(?:studio|news):[a-zA-Z0-9_-]+\]\s*/g, ' ')
    .trim();
  if (!raw) return [];
  return raw
    .split(/[،,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function getArticleWordCount(article: Article): number {
  const blocksText =
    article.blocks && article.blocks.length > 0
      ? article.blocks
          .map((b) => b.content.text ?? (b.content.items ?? []).join(' '))
          .filter(Boolean)
          .join(' ')
      : '';
  const source = (article.body_text || blocksText || article.excerpt || '').trim();
  if (!source) return 0;
  return source.split(/\s+/).filter(Boolean).length;
}

export type ContentLengthBucket = 'all' | 'short' | 'medium' | 'long';

export function getContentLengthBucket(wordCount: number): Exclude<ContentLengthBucket, 'all'> {
  if (wordCount < 300) return 'short';
  if (wordCount < 1000) return 'medium';
  return 'long';
}

export function contentLengthBucketLabel(bucket: Exclude<ContentLengthBucket, 'all'>): string {
  switch (bucket) {
    case 'short':
      return 'قصير';
    case 'medium':
      return 'متوسط';
    default:
      return 'طويل';
  }
}

export type ContentSortOption =
  | 'updated_desc'
  | 'updated_asc'
  | 'created_desc'
  | 'created_asc'
  | 'published_desc'
  | 'published_asc'
  | 'words_desc'
  | 'words_asc'
  | 'title_asc';

export type ContentDateField = 'updated_at' | 'created_at' | 'published_at';

export interface ContentFilterState {
  search: string;
  sort: ContentSortOption;
  status: 'all' | ArticleStatus;
  kind: 'all' | ContentKind;
  categoryId: 'all' | string;
  source: 'all' | ContentCreationSource;
  length: ContentLengthBucket;
  poetrySpecialty: 'all' | PoetrySpecialty;
  dateField: ContentDateField;
  dateFrom: string;
  dateTo: string;
}

export const DEFAULT_CONTENT_FILTER_STATE: ContentFilterState = {
  search: '',
  sort: 'updated_desc',
  status: 'all',
  kind: 'all',
  categoryId: 'all',
  source: 'all',
  length: 'all',
  poetrySpecialty: 'all',
  dateField: 'updated_at',
  dateFrom: '',
  dateTo: '',
};

export function createInitialFilterState(
  overrides?: Partial<ContentFilterState>
): ContentFilterState {
  return {
    ...DEFAULT_CONTENT_FILTER_STATE,
    ...overrides,
  };
}

export function countActiveContentFilters(
  state: ContentFilterState,
  options?: { ignoreStatus?: boolean; ignoreSource?: boolean; ignorePoetrySpecialty?: boolean }
): number {
  let count = 0;
  if (state.search.trim()) count += 1;
  if (!options?.ignoreStatus && state.status !== 'all') count += 1;
  if (state.kind !== 'all') count += 1;
  if (state.categoryId !== 'all') count += 1;
  if (!options?.ignoreSource && state.source !== 'all') count += 1;
  if (state.length !== 'all') count += 1;
  if (!options?.ignorePoetrySpecialty && state.poetrySpecialty !== 'all') count += 1;
  if (state.dateFrom) count += 1;
  if (state.dateTo) count += 1;
  return count;
}

function getTimestamp(value?: string | null): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function getArticleDateValue(article: Article, field: ContentDateField): string | null {
  if (field === 'created_at') return article.created_at ?? null;
  if (field === 'published_at') return article.published_at ?? null;
  return article.updated_at || article.created_at || null;
}

function parseBoundaryStart(dateStr: string): number | null {
  if (!dateStr) return null;
  const ms = new Date(`${dateStr}T00:00:00`).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function parseBoundaryEnd(dateStr: string): number | null {
  if (!dateStr) return null;
  const ms = new Date(`${dateStr}T23:59:59.999`).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function filterAndSortArticles(params: {
  items: Article[];
  filters: ContentFilterState;
  smartEditorIds: Set<string>;
  ignoreStatus?: boolean;
  ignoreSource?: boolean;
}): Article[] {
  const { items, filters, smartEditorIds, ignoreStatus = false, ignoreSource = false } = params;
  const query = filters.search.trim().toLowerCase();
  const fromMs = parseBoundaryStart(filters.dateFrom);
  const toMs = parseBoundaryEnd(filters.dateTo);

  const filtered = items.filter((item) => {
    if (!ignoreStatus && filters.status !== 'all' && item.status !== filters.status) {
      return false;
    }
    if (filters.kind !== 'all' && item.kind !== filters.kind) {
      return false;
    }
    if (filters.categoryId !== 'all') {
      if (filters.categoryId === '__none__') {
        if (item.category_id) return false;
      } else if (item.category_id !== filters.categoryId) {
        return false;
      }
    }
    if (!ignoreSource && filters.source !== 'all') {
      const src = detectContentSource(item, smartEditorIds);
      if (src !== filters.source) return false;
    }
    if (filters.length !== 'all') {
      const wc = getArticleWordCount(item);
      if (getContentLengthBucket(wc) !== filters.length) return false;
    }
    if (filters.poetrySpecialty !== 'all') {
      if (item.kind !== 'poem' || inferPoetrySpecialty(item) !== filters.poetrySpecialty) {
        return false;
      }
    }
    if (fromMs !== null || toMs !== null) {
      const itemMs = getTimestamp(getArticleDateValue(item, filters.dateField));
      if (itemMs === null) return false;
      if (fromMs !== null && itemMs < fromMs) return false;
      if (toMs !== null && itemMs > toMs) return false;
    }
    if (query) {
      const poetName = item.kind === 'poem' ? resolvePoemPoetName(item) ?? '' : '';
      const tagNames = (item.tags ?? []).map((t) => t.name).join(' ');
      const haystack = [
        item.title,
        item.subtitle,
        item.excerpt,
        item.seo_title ?? '',
        item.seo_description ?? '',
        item.slug,
        item.author?.display_name ?? '',
        item.category?.name_ar ?? '',
        item.category?.name_en ?? '',
        item.poetry_type ?? '',
        poetName,
        tagNames,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (filters.sort) {
      case 'updated_asc': {
        const av = getTimestamp(a.updated_at || a.created_at) ?? 0;
        const bv = getTimestamp(b.updated_at || b.created_at) ?? 0;
        return av - bv;
      }
      case 'created_desc': {
        const av = getTimestamp(a.created_at) ?? 0;
        const bv = getTimestamp(b.created_at) ?? 0;
        return bv - av;
      }
      case 'created_asc': {
        const av = getTimestamp(a.created_at) ?? 0;
        const bv = getTimestamp(b.created_at) ?? 0;
        return av - bv;
      }
      case 'published_desc': {
        const av = getTimestamp(a.published_at) ?? 0;
        const bv = getTimestamp(b.published_at) ?? 0;
        return bv - av;
      }
      case 'published_asc': {
        const av = getTimestamp(a.published_at) ?? 0;
        const bv = getTimestamp(b.published_at) ?? 0;
        return av - bv;
      }
      case 'words_desc':
        return getArticleWordCount(b) - getArticleWordCount(a);
      case 'words_asc':
        return getArticleWordCount(a) - getArticleWordCount(b);
      case 'title_asc':
        return a.title.localeCompare(b.title, 'ar');
      case 'updated_desc':
      default: {
        const av = getTimestamp(a.updated_at || a.created_at) ?? 0;
        const bv = getTimestamp(b.updated_at || b.created_at) ?? 0;
        return bv - av;
      }
    }
  });

  return sorted;
}
