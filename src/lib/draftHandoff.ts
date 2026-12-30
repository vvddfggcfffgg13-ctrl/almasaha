/**
 * Unified Regular Drafts Handoff Adapter (Browser & Server Safe).
 *
 * Maps completed items from BOTH:
 *   1. ALMASAHA AI Editorial Production Studio (`EditorialStudioBatchItem`)
 *   2. ALMASAHA Newsroom (`NewsItem`)
 * into the EXACT existing magazine database schema (`public.articles` + `public.article_blocks`)
 * with ZERO schema changes, ZERO new tables, and ZERO new columns.
 */

import type { EditorialStudioBatchItem } from './mediaStudioTypes.ts';
import type { NewsItem } from './newsTypes.ts';
import type { ArticleBlock, ArticleSourceItem, BlockType, ContentKind } from '../types/database.ts';

export type DraftHandoffStatus =
  | 'producing'
  | 'ready'
  | 'transferring'
  | 'transferred'
  | 'retry_pending';

export const HANDOFF_STATUS_LABELS_AR: Record<DraftHandoffStatus, string> = {
  producing: 'قيد الإنتاج',
  ready: 'مكتمل وجاهز للنقل',
  transferring: 'جارٍ النقل',
  transferred: 'نُقل بنجاح إلى المسودات الاعتيادية',
  retry_pending: 'تعذّر النقل، بانتظار إعادة المحاولة',
};

export interface RegularArticleBlockPayload {
  block_order: number;
  block_type: BlockType;
  content: ArticleBlock['content'];
}

/**
 * Strictly mirrors ONLY real existing columns of `public.articles`.
 * Never includes non-existent fields such as `body_blocks`.
 */
export interface RegularArticlePayload {
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  cover_image_url: string | null;
  cover_caption: string;
  author_id: string | null;
  created_by: string | null;
  category_id: string | null;
  kind: ContentKind;
  poetry_type: string | null;
  body_text: string;
  status: 'draft';
  is_featured: boolean;
  is_editors_pick: boolean;
  is_visible: boolean;
  allow_comments: boolean;
  reading_time_minutes: number;
  published_at: null;
  scheduled_at: null;
  seo_title: string;
  seo_description: string;
}

export interface RegularDraftBundle {
  sourceSystem: 'editorial_studio' | 'newsroom';
  sourceItemId: string;
  markerTag: string;
  categorySlug: string;
  keywords: string[];
  article: RegularArticlePayload;
  blocks: RegularArticleBlockPayload[];
  sources: ArticleSourceItem[];
}

export function buildHandoffMarker(sourceSystem: 'editorial_studio' | 'newsroom', sourceItemId: string): string {
  const prefix = sourceSystem === 'editorial_studio' ? 'studio' : 'news';
  const cleanId = String(sourceItemId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
  return `[${prefix}:${cleanId}]`;
}

export function buildDeterministicDraftSlug(
  sourceSystem: 'editorial_studio' | 'newsroom',
  sourceItemId: string,
  title: string
): string {
  const prefix = sourceSystem === 'editorial_studio' ? 'studio' : 'news';
  const cleanTitle = String(title || '')
    .toLowerCase()
    .replace(/[^\x00-\x7F]+/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);

  // Short deterministic FNV-1a hash of the sourceItemId so retries & edits map to the same slug
  const raw = `${prefix}:${String(sourceItemId || '').trim()}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36);
  const safeCore = cleanTitle || (prefix === 'studio' ? 'article' : 'news');
  return `${prefix}-${safeCore}-${suffix}`.slice(0, 100);
}

export function countPlainWords(text: string): number {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 0;
  return cleaned.split(' ').filter((w) => w.length >= 2).length;
}

export function estimateReadingTimeMinutes(text: string): number {
  const words = countPlainWords(text);
  return Math.max(1, Math.ceil(words / 200));
}

function buildSeoDescriptionWithMeta(params: {
  summary: string;
  keywords: string[];
  markerTag: string;
}): string {
  const marker = params.markerTag;
  const kwList = params.keywords
    .map((k) => String(k || '').trim())
    .filter((k) => k.length >= 2)
    .slice(0, 8);
  const kwPart = kwList.length > 0 ? ` | كلمات مفتاحية: ${kwList.join('، ')}` : '';
  const tail = `${kwPart} ${marker}`.trim();
  const maxSummary = Math.max(40, 320 - tail.length - 1);
  const cleanSummary = String(params.summary || '').replace(/\s+/g, ' ').trim().slice(0, maxSummary);
  return `${cleanSummary} ${tail}`.trim();
}

function extractSimpleArabicKeywords(title: string, summary: string, domainOrCategory?: string): string[] {
  const stop = new Set([
    'في', 'من', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي',
    'الذين', 'كان', 'كانت', 'يكون', 'بين', 'حول', 'نحو', 'بعد', 'قبل', 'أو', 'ثم',
    'لكن', 'كما', 'أن', 'إن', 'قد', 'لقد', 'ما', 'لا', 'لم', 'لن', 'كل', 'بعض', 'عند',
  ]);
  const text = `${title || ''} ${summary || ''}`
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const freq = new Map<string, number>();
  for (const w of text.split(' ')) {
    const clean = w.trim();
    if (clean.length < 4 || stop.has(clean)) continue;
    freq.set(clean, (freq.get(clean) || 0) + 1);
  }
  const ranked = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => w);
  if (domainOrCategory && !ranked.includes(domainOrCategory)) {
    ranked.unshift(domainOrCategory);
  }
  return ranked.slice(0, 7);
}

export function sanitizeHttpsOrSafeMediaUrl(url: string | undefined | null): string | null {
  const raw = String(url || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(raw) && raw.length <= 3_500_000) {
    return raw;
  }
  return null;
}

/**
 * Strictly maps a single Editorial Studio block into `public.article_blocks` format:
 *   - `'heading'` -> `'heading2'`
 *   - flat `title` / `text` / `items` / `url` / `alt` / `caption` -> nested `content: { ... }`
 */
export function mapStudioBlockToArticleBlock(
  block: EditorialStudioBatchItem['blocks'][number],
  order: number
): RegularArticleBlockPayload | null {
  if (!block || typeof block !== 'object') return null;

  if (block.block_type === 'heading') {
    const headingText = String(block.title || block.text || '').trim();
    if (!headingText) return null;
    return {
      block_order: order,
      block_type: 'heading2',
      content: { text: headingText },
    };
  }

  if (block.block_type === 'quote') {
    const quoteText = String(block.text || block.title || '').trim();
    if (!quoteText) return null;
    return {
      block_order: order,
      block_type: 'quote',
      content: { text: quoteText },
    };
  }

  if (block.block_type === 'list') {
    const items = Array.isArray(block.items)
      ? block.items.map((x) => String(x || '').trim()).filter(Boolean)
      : [];
    if (items.length === 0) return null;
    return {
      block_order: order,
      block_type: 'list',
      content: { items },
    };
  }

  if (block.block_type === 'image') {
    const safeUrl = sanitizeHttpsOrSafeMediaUrl(block.url);
    if (!safeUrl) return null;
    return {
      block_order: order,
      block_type: 'image',
      content: {
        url: safeUrl,
        alt: String(block.alt || block.caption || '').trim(),
        caption: String(block.caption || '').trim(),
      },
    };
  }

  const paraText = String(block.text || block.title || '').trim();
  if (!paraText) return null;
  return {
    block_order: order,
    block_type: 'paragraph',
    content: { text: paraText },
  };
}

export function buildSourcesCalloutBlock(
  sources: ArticleSourceItem[],
  order: number
): RegularArticleBlockPayload | null {
  const cleanSources: ArticleSourceItem[] = (sources || [])
    .map((s, idx) => {
      const title = String(s?.title || s?.source_name || '').trim();
      const source_name = String(s?.source_name || '').trim();
      const rawUrl = String(s?.url || '').trim();
      const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
      return {
        id: s?.id || `src_${order}_${idx}`,
        source_name,
        title,
        url,
        open_in_new_tab: true,
      };
    })
    .filter((s) => s.title || s.source_name || s.url);

  if (cleanSources.length === 0) return null;
  return {
    block_order: order,
    block_type: 'callout',
    content: {
      role: 'sources',
      title: 'المصادر والمراجع',
      text: cleanSources
        .map((s) => [s.source_name, s.title, s.url].filter(Boolean).join(' — '))
        .join('\n'),
      sources: cleanSources,
    },
  };
}

/**
 * Checks whether an Editorial Studio batch item is strictly eligible
 * for automatic handoff into the magazine's regular `articles` drafts table.
 *
 * Rejects:
 *   - planned / generating / searching_media / excluded / failed items
 *   - missing title or empty blocks
 *   - word count below target
 *   - failed quality check (when explicitly marked failed)
 */
export function isStudioItemEligibleForHandoff(item: EditorialStudioBatchItem): {
  eligible: boolean;
  reason?: string;
} {
  if (!item || typeof item !== 'object') {
    return { eligible: false, reason: 'بيانات المادة غير صالحة.' };
  }
  if (item.status === 'planned') return { eligible: false, reason: 'المقال لا يزال قيد التخطيط.' };
  if (item.status === 'generating') return { eligible: false, reason: 'المقال لا يزال قيد التوليد.' };
  if (item.status === 'searching_media') return { eligible: false, reason: 'جارٍ البحث عن صور المقال.' };
  if (item.status === 'excluded') return { eligible: false, reason: 'المقال مستبعد من الدفعة.' };
  if (item.status === 'failed') return { eligible: false, reason: 'تعذّر إكمال توليد المقال.' };

  const title = String(item.title || '').trim();
  if (title.length < 4) {
    return { eligible: false, reason: 'عنوان المقال غير مكتمل.' };
  }
  if (!Array.isArray(item.blocks) || item.blocks.length === 0) {
    return { eligible: false, reason: 'محتوى المقال فارغ.' };
  }
  const bodyText = item.blocks
    .map((b) => [b.title || '', b.text || '', (b.items || []).join(' ')].join(' '))
    .join(' ');
  const actualWords = countPlainWords(bodyText);
  const target = Math.max(100, Number(item.targetWordCount) || 400);
  if (actualWords < target) {
    return {
      eligible: false,
      reason: `المقال ناقص (${actualWords} من ${target} كلمة مطلوبة).`,
    };
  }
  if (item.qualityCheck && item.qualityCheck.passed === false) {
    const issueText = item.qualityCheck.issues?.length
      ? item.qualityCheck.issues.join(' ')
      : 'لم يجتز فحص الجودة.';
    return { eligible: false, reason: `لم يجتز المقال فحص الجودة: ${issueText}` };
  }

  return { eligible: true };
}

function resolveStudioKind(domain: EditorialStudioBatchItem['domain']): ContentKind {
  if (domain === 'investigations') return 'investigation';
  return 'article';
}

export function buildArticlePayloadFromStudioItem(params: {
  item: EditorialStudioBatchItem;
  categoryId?: string | null;
  authorId?: string | null;
  createdBy?: string | null;
  keywords?: string[];
  seoTitle?: string;
  seoDescription?: string;
}): RegularDraftBundle {
  const { item } = params;
  const markerTag = buildHandoffMarker('editorial_studio', item.id);
  const slug =
    item.linkedSlug?.trim() ||
    buildDeterministicDraftSlug('editorial_studio', item.id, item.title || item.plannedTopic);

  const mappedBlocks: RegularArticleBlockPayload[] = [];
  for (const rawBlock of item.blocks || []) {
    const mapped = mapStudioBlockToArticleBlock(rawBlock, mappedBlocks.length);
    if (mapped) mappedBlocks.push(mapped);
  }

  const sources: ArticleSourceItem[] = (item.sources || []).map((s, idx) => ({
    id: `studio_src_${idx}`,
    source_name: String(s.source_name || '').trim(),
    title: String(s.title || '').trim(),
    url: /^https?:\/\//i.test(String(s.url || '').trim()) ? String(s.url).trim() : '',
    open_in_new_tab: true,
  }));

  const sourcesBlock = buildSourcesCalloutBlock(sources, mappedBlocks.length);
  if (sourcesBlock) {
    mappedBlocks.push(sourcesBlock);
  }

  const plainBody = mappedBlocks
    .filter((b) => !(b.block_type === 'callout' && b.content.role === 'sources'))
    .map((b) => b.content.text ?? (b.content.items ?? []).join('\n'))
    .filter(Boolean)
    .join('\n\n');

  const coverUrl =
    sanitizeHttpsOrSafeMediaUrl(item.coverBlueprint?.savedCoverUrl) ||
    sanitizeHttpsOrSafeMediaUrl(item.imageUrl) ||
    sanitizeHttpsOrSafeMediaUrl(item.imageCandidate?.url) ||
    null;

  const coverCaption = [
    item.imageCandidate?.attributionText || '',
    item.imageCandidate?.sourceName ? `المصدر: ${item.imageCandidate.sourceName}` : '',
  ]
    .filter(Boolean)
    .join(' — ')
    .slice(0, 240);

  const keywords =
    Array.isArray(params.keywords) && params.keywords.length > 0
      ? params.keywords
      : Array.isArray(item.keywords) && item.keywords.length > 0
      ? item.keywords
      : extractSimpleArabicKeywords(item.title, item.summary, item.coverBlueprint?.categoryLabel);

  const excerpt = String(item.summary || '').trim() || plainBody.slice(0, 260).trim();
  const seoTitle = String(params.seoTitle || item.title || item.plannedTopic).trim().slice(0, 140);
  const seoDescription = buildSeoDescriptionWithMeta({
    summary: params.seoDescription || excerpt,
    keywords,
    markerTag,
  });

  const article: RegularArticlePayload = {
    slug,
    title: String(item.title || item.plannedTopic).trim().slice(0, 220),
    subtitle: String(item.subtitle || '').trim().slice(0, 320),
    excerpt: excerpt.slice(0, 500),
    cover_image_url: coverUrl,
    cover_caption: coverCaption,
    author_id: params.authorId ?? item.authorId ?? null,
    created_by: params.createdBy ?? null,
    category_id: params.categoryId ?? null,
    kind: resolveStudioKind(item.domain),
    poetry_type: null,
    body_text: plainBody,
    status: 'draft',
    is_featured: false,
    is_editors_pick: false,
    is_visible: true,
    allow_comments: true,
    reading_time_minutes: estimateReadingTimeMinutes(`${excerpt} ${plainBody}`),
    published_at: null,
    scheduled_at: null,
    seo_title: seoTitle,
    seo_description: seoDescription,
  };

  return {
    sourceSystem: 'editorial_studio',
    sourceItemId: item.id,
    markerTag,
    categorySlug: item.categorySlug || 'culture-arts',
    keywords,
    article,
    blocks: mappedBlocks,
    sources,
  };
}

function mapNewsCategoryToMagazineSlug(category: NewsItem['category']): string {
  switch (category) {
    case 'culture':
    case 'art':
    case 'literature':
      return 'culture-arts';
    case 'society':
      return 'society';
    default:
      return 'contemporary-issues';
  }
}

export function buildArticlePayloadFromNewsItem(params: {
  item: NewsItem;
  categoryId?: string | null;
  authorId?: string | null;
  createdBy?: string | null;
}): RegularDraftBundle {
  const { item } = params;
  const markerTag = buildHandoffMarker('newsroom', item.id);
  const slug =
    item.linkedArticleSlug?.trim() ||
    buildDeterministicDraftSlug('newsroom', item.id, item.title || item.originalTitle);

  const rawBody = String(item.body || item.summary || '').trim();
  const blocks: RegularArticleBlockPayload[] = [];
  const paragraphs = rawBody
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const chunk of paragraphs) {
    if (chunk.startsWith('### ')) {
      blocks.push({
        block_order: blocks.length,
        block_type: 'heading3',
        content: { text: chunk.replace(/^###\s+/, '').trim() },
      });
    } else if (chunk.startsWith('## ')) {
      blocks.push({
        block_order: blocks.length,
        block_type: 'heading2',
        content: { text: chunk.replace(/^##\s+/, '').trim() },
      });
    } else if (chunk.startsWith('> ')) {
      blocks.push({
        block_order: blocks.length,
        block_type: 'quote',
        content: { text: chunk.replace(/^>\s+/, '').trim() },
      });
    } else if (chunk.split('\n').every((line) => line.trim().startsWith('- '))) {
      blocks.push({
        block_order: blocks.length,
        block_type: 'list',
        content: {
          items: chunk
            .split('\n')
            .map((line) => line.replace(/^\s*-\s+/, '').trim())
            .filter(Boolean),
        },
      });
    } else {
      blocks.push({
        block_order: blocks.length,
        block_type: 'paragraph',
        content: { text: chunk },
      });
    }
  }

  const sources: ArticleSourceItem[] = [];
  if (item.sourceName || item.sourceUrl) {
    sources.push({
      id: `news_src_0`,
      source_name: String(item.sourceName || '').trim(),
      title: String(item.originalTitle || item.title || '').trim(),
      url: /^https?:\/\//i.test(String(item.sourceUrl || '').trim())
        ? String(item.sourceUrl).trim()
        : '',
      open_in_new_tab: true,
    });
  }
  if (Array.isArray(item.additionalSources)) {
    item.additionalSources.forEach((extra, idx) => {
      if (extra?.name || extra?.url) {
        sources.push({
          id: `news_src_${idx + 1}`,
          source_name: String(extra.name || '').trim(),
          title: String(extra.name || '').trim(),
          url: /^https?:\/\//i.test(String(extra.url || '').trim()) ? String(extra.url).trim() : '',
          open_in_new_tab: true,
        });
      }
    });
  }
  const sourcesBlock = buildSourcesCalloutBlock(sources, blocks.length);
  if (sourcesBlock) blocks.push(sourcesBlock);

  const plainBody = blocks
    .filter((b) => !(b.block_type === 'callout' && b.content.role === 'sources'))
    .map((b) => b.content.text ?? (b.content.items ?? []).join('\n'))
    .filter(Boolean)
    .join('\n\n');

  const coverUrl =
    sanitizeHttpsOrSafeMediaUrl(item.coverUrl) ||
    sanitizeHttpsOrSafeMediaUrl(item.imageUrl) ||
    null;

  const keywords =
    Array.isArray(item.keywords) && item.keywords.length > 0
      ? item.keywords.slice(0, 7)
      : extractSimpleArabicKeywords(item.title, item.summary, item.category);

  const excerpt = String(item.summary || '').trim() || plainBody.slice(0, 260).trim();
  const seoTitle = String(item.title || item.originalTitle).trim().slice(0, 140);
  const seoDescription = buildSeoDescriptionWithMeta({
    summary: excerpt,
    keywords,
    markerTag,
  });

  const article: RegularArticlePayload = {
    slug,
    title: String(item.title || item.originalTitle).trim().slice(0, 220),
    subtitle: '',
    excerpt: excerpt.slice(0, 500),
    cover_image_url: coverUrl,
    cover_caption: String(item.imageAttribution || item.imageAlt || '').trim().slice(0, 240),
    author_id: params.authorId ?? null,
    created_by: params.createdBy ?? null,
    category_id: params.categoryId ?? null,
    kind: 'article',
    poetry_type: null,
    body_text: plainBody,
    status: 'draft',
    is_featured: false,
    is_editors_pick: false,
    is_visible: true,
    allow_comments: true,
    reading_time_minutes: estimateReadingTimeMinutes(`${excerpt} ${plainBody}`),
    published_at: null,
    scheduled_at: null,
    seo_title: seoTitle,
    seo_description: seoDescription,
  };

  return {
    sourceSystem: 'newsroom',
    sourceItemId: item.id,
    markerTag,
    categorySlug: mapNewsCategoryToMagazineSlug(item.category),
    keywords,
    article,
    blocks,
    sources,
  };
}
