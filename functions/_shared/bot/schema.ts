/**
 * Schema mapping, validation, text fingerprinting, and Upsert classification
 * for ALMASAHA's Poetry Bot Integration API (`/api/bot/v1/*`).
 *
 * Maps the `poetry_collection` JSON format produced by the Telegram bot
 * (`{ format, type, poet, poems, media, warning, ... }`), as well as
 * `{ poets: [...] }`, wrapped `{ payload / data / collection }`, and flat arrays,
 * cleanly onto the existing Supabase schema:
 *   - `public.poets` (013 + 018)
 *   - `public.articles` with `kind = 'poem'` and `poet_id` FK (001 + 013 + 018)
 *
 * Preserves diacritics, punctuation, line breaks, stanzas, and Iraqi letters
 * (گ، چ، ژ، پ) verbatim.
 */

import {
  formatPoemMetaSubtitle,
  IRAQI_POETRY_TYPE_VALUES,
  normalizeClassicalPoetryForm,
  type PoetrySpecialty,
} from '../../../src/lib/poetryConfig.ts';
import {
  normalizeForSearchComparison,
  normalizePoetName,
  slugifyPoetName,
} from '../../../src/lib/poetsConfig.ts';

export type BotRecordDisposition = 'new' | 'existing' | 'needs_update' | 'conflict';
export type BotPublishStatus = 'draft' | 'published';

export interface BotValidationIssue {
  path: string;
  field?: string;
  poemIndex?: number;
  message: string;
  fixHint?: string;
  severity: 'error' | 'warning';
}

export interface BotPoetMedia {
  type: string;
  url: string | null;
  mediaId: string | null;
  alt: string;
}

export interface NormalizedBotPoet {
  externalId: string;
  slug: string;
  sourceName: string;
  sourceRef: string;
  fullName: string;
  englishName: string;
  normalizedName: string;
  era: string;
  poeticSchool: string;
  birthYear: string;
  deathYear: string;
  birthPlace: string;
  deathPlace: string;
  nationality: string;
  country: string;
  shortBio: string;
  literaryBiography: string;
  notableWorks: string[];
  media: BotPoetMedia | null;
  requestedStatus: BotPublishStatus;
  extraInfo: Record<string, string>;
}

export interface NormalizedBotPoem {
  externalId: string;
  slug: string;
  sourceName: string;
  sourceRef: string;
  sourceUrl: string;
  title: string;
  rawText: string;
  lines: string[];
  meter: string;
  rhyme: string;
  rawi: string;
  style: string;
  rawType: string;
  purpose: string;
  diwan: string;
  era: string;
  categorySlug: 'poetry' | 'iraqi-popular-poetry';
  specialty: PoetrySpecialty;
  requestedStatus: BotPublishStatus;
  fromKnowledge: boolean;
  warning: string;
  extraMeta: Record<string, string>;
  figureRef?: { id?: string; slug?: string; name?: string } | null;
  fingerprint: string;
  path: string;
}

export interface NormalizedBotMediaItem {
  type: string;
  url: string | null;
  mediaId: string | null;
  alt: string;
  role: string;
}

export interface NormalizedBotCollection {
  format: string;
  type: string;
  warning: string;
  extraMeta: Record<string, string>;
  poet: NormalizedBotPoet;
  poems: NormalizedBotPoem[];
  media: NormalizedBotMediaItem[];
  sourceName: string;
  path: string;
}

export interface BotParseResult {
  ok: boolean;
  collections: NormalizedBotCollection[];
  issues: BotValidationIssue[];
  errors: BotValidationIssue[];
  warnings: BotValidationIssue[];
  summary: {
    poetsCount: number;
    poemsCount: number;
    skippedPoemsCount: number;
    fromKnowledgeCount: number;
    sourcesCount: number;
    mediaCount: number;
    errorCount: number;
    warningCount: number;
  };
}

export interface ExistingPoetRow {
  id: string;
  slug: string;
  full_name: string;
  normalized_name: string;
  era: string;
  country: string;
  birth_info: string;
  death_info: string;
  poetic_school: string;
  short_bio: string;
  literary_biography: string;
  avatar_url: string | null;
  status: string;
  source_name: string | null;
  source_ref: string | null;
  extra_info?: Record<string, string> | null;
}

export interface ExistingPoemRow {
  id: string;
  slug: string;
  title: string;
  poet_id: string | null;
  source_ref: string | null;
  body_text: string | null;
  subtitle: string | null;
  status: string;
  is_visible: boolean;
  published_at: string | null;
  poem_meter?: string | null;
  poem_rhyme?: string | null;
  poem_purpose?: string | null;
}

const KNOWN_ROOT_KEYS = new Set([
  'format',
  'type',
  'poet',
  'poems',
  'media',
  'warning',
  'warnings',
  'poets',
  'source',
  'source_name',
  'sourceName',
  'payload',
  'data',
  'collection',
  'result',
  'options',
]);

const KNOWN_POET_KEYS = new Set([
  'id',
  'externalId',
  'slug',
  'name',
  'full_name',
  'fullName',
  'english_name',
  'englishName',
  'era',
  'school',
  'poetic_school',
  'birthYear',
  'birth_year',
  'birth_info',
  'deathYear',
  'death_year',
  'death_info',
  'birthPlace',
  'birth_place',
  'deathPlace',
  'death_place',
  'nationality',
  'country',
  'biography',
  'literary_biography',
  'bio',
  'short_bio',
  'shortBio',
  'status',
  'media',
  'image',
  'avatar_url',
  'notable_works',
  'diwans',
  'source',
  'source_ref',
  'sourceRef',
  'extra_info',
  'poems',
]);

const KNOWN_POEM_KEYS = new Set([
  'id',
  'externalId',
  'slug',
  'title',
  'name',
  'type',
  'style',
  'poetry_type',
  'poemType',
  'era',
  'text',
  'rawText',
  'body_text',
  'body',
  'verses',
  'content',
  'lines',
  'meter',
  'rhyme',
  'rawi',
  'purpose',
  'theme',
  'diwan',
  'figure',
  'figure_id',
  'figureId',
  'figure_slug',
  'figureSlug',
  'figure_name',
  'figureName',
  'diwan_or_source',
  'source',
  'source_name',
  'sourceName',
  'sourceUrl',
  'source_url',
  'internal_source_url',
  'source_ref',
  'sourceRef',
  'category',
  'category_slug',
  'status',
  'publication_status',
  'fromKnowledge',
  'from_knowledge',
  'warning',
  'warnings',
]);

function asStr(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function asBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes';
  }
  return v === 1;
}

function serializeExtraValue(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.trim().slice(0, 1200);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try {
    return JSON.stringify(v).slice(0, 1200);
  } catch {
    return '';
  }
}

function collectExtraFields(
  obj: Record<string, unknown>,
  knownKeys: Set<string>,
  target: Record<string, string>,
  prefix = ''
): void {
  for (const [k, v] of Object.entries(obj)) {
    if (knownKeys.has(k)) continue;
    const sv = serializeExtraValue(v);
    if (sv) target[prefix ? `${prefix}_${k}` : k] = sv;
  }
}

function formatWarningValue(v: unknown): string {
  if (!v) return '';
  if (typeof v === 'string') return v.trim();
  if (Array.isArray(v)) {
    return v
      .map((item) => (typeof item === 'string' ? item.trim() : serializeExtraValue(item)))
      .filter(Boolean)
      .join(' · ');
  }
  return serializeExtraValue(v);
}

/**
 * Unwraps stringified or nested wrapper payloads (`{ payload }`, `{ data }`,
 * `{ collection }`, `{ result }`) up to 3 levels safely without throwing.
 */
export function unwrapBotPayload(rawInput: unknown): { ok: true; data: unknown } | { ok: false; error: string } {
  let current: unknown = rawInput;
  for (let depth = 0; depth < 3; depth++) {
    if (typeof current === 'string') {
      const trimmed = current.trim();
      if (!trimmed) return { ok: false, error: 'محتوى حقل البيانات (payload) فارغ.' };
      try {
        current = JSON.parse(trimmed);
        continue;
      } catch (err) {
        return {
          ok: false,
          error: `تعذّر فك ترميز نص JSON داخل payload: ${err instanceof Error ? err.message : 'صيغة غير صالحة'}.`,
        };
      }
    }
    if (current && typeof current === 'object' && !Array.isArray(current)) {
      const obj = current as Record<string, unknown>;
      // Only unwrap if the object doesn't itself carry poet/poems/poets
      if (!('poet' in obj) && !('poems' in obj) && !('poets' in obj)) {
        for (const wrapperKey of ['payload', 'data', 'collection', 'result']) {
          if (wrapperKey in obj && obj[wrapperKey] !== undefined && obj[wrapperKey] !== null) {
            current = obj[wrapperKey];
            break;
          }
        }
        if (current !== obj) continue;
      }
    }
    break;
  }
  return { ok: true, data: current };
}

function preservePoemLine(line: unknown): string {
  if (typeof line === 'string') return line.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (line && typeof line === 'object' && !Array.isArray(line)) {
    const o = line as Record<string, unknown>;
    const a = typeof o.first === 'string'
      ? o.first
      : typeof o.sadr === 'string'
        ? o.sadr
        : typeof o.hemistich1 === 'string'
          ? o.hemistich1
          : asStr(o.first || o.sadr || o.hemistich1);
    const b = typeof o.second === 'string'
      ? o.second
      : typeof o.ajuz === 'string'
        ? o.ajuz
        : typeof o.hemistich2 === 'string'
          ? o.hemistich2
          : asStr(o.second || o.ajuz || o.hemistich2);
    return [a, b].filter((x) => x.length > 0).join(' ... ');
  }
  return '';
}

function preservePoemText(v: unknown): string {
  if (typeof v === 'string') {
    return v.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }
  if (Array.isArray(v)) {
    return v.map((line) => preservePoemLine(line)).join('\n');
  }
  return '';
}

/**
 * Picks the first NON-EMPTY text field so an empty `rawText: ""` never shadows
 * valid `text` or `lines` arrays from the Telegram bot!
 */
function extractFirstNonEmptyPoemText(pm: Record<string, unknown>): string {
  const candidates = [
    pm.rawText,
    pm.text,
    pm.body_text,
    pm.body,
    pm.verses,
    pm.content,
    pm.lines,
  ];
  for (const cand of candidates) {
    const text = preservePoemText(cand);
    if (text.trim().length > 0) return text;
  }
  return '';
}

function extractPoemLines(pm: Record<string, unknown>, fallbackRawText: string): string[] {
  if (Array.isArray(pm.lines) && pm.lines.length > 0) {
    const mapped = pm.lines.map((line) => preservePoemLine(line));
    if (mapped.some((l) => l.trim().length > 0)) return mapped;
  }
  return fallbackRawText ? fallbackRawText.split('\n') : [];
}

function makeSafeSlug(raw: string, fallback: string): string {
  const cleaned = slugifyPoetName(raw);
  if (cleaned && cleaned !== 'poet') return cleaned.slice(0, 96);
  const ascii = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (ascii || fallback).slice(0, 96);
}

/**
 * Validates external URLs for safety (blocks javascript:, data:, loopback, and private hosts).
 */
export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    host === '169.254.169.254' ||
    /^10\./.test(host) ||
    /^127\./.test(host) ||
    /^0\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^fc|^fd|^fe80:/i.test(host)
  ) {
    return false;
  }
  return true;
}

/**
 * Normalizes poem text for duplicate fingerprinting WITHOUT mutating the stored verbatim text.
 */
export function normalizeTextForFingerprint(raw: string): string {
  return normalizeForSearchComparison(raw || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function computePoemFingerprint(rawText: string): Promise<string> {
  const canonical = normalizeTextForFingerprint(rawText);
  if (!canonical) return '';
  const data = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 16; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function mapBotPoetryStyle(rawStyle: string): string {
  const trimmed = (rawStyle || '').trim();
  const lower = trimmed.toLowerCase();
  if (!trimmed || lower === 'poem' || lower === 'vertical' || lower === 'classical' || lower === 'amoodi') {
    return 'عمودي';
  }
  if (lower === 'free' || lower === 'free_verse' || lower === 'tafila') {
    return 'التفعيلة';
  }
  if (lower === 'prose' || lower === 'prose_poem' || lower === 'nathr') {
    return 'قصيدة نثر';
  }
  if (lower === 'iraqi_popular' || lower === 'popular' || lower === 'folk') {
    return 'الشعر الشعبي العمودي';
  }
  return trimmed;
}

function detectCategoryAndSpecialty(params: {
  rawCategory?: string;
  rawStyle?: string;
  rawEra?: string;
}): { categorySlug: 'poetry' | 'iraqi-popular-poetry'; specialty: PoetrySpecialty } {
  const cat = (params.rawCategory || '').trim().toLowerCase();
  const style = (params.rawStyle || '').trim();
  const styleLower = style.toLowerCase();
  const era = (params.rawEra || '').trim();
  const isFolk =
    cat === 'iraqi-popular-poetry' ||
    cat === 'folk' ||
    cat === 'popular' ||
    styleLower === 'iraqi_popular' ||
    styleLower === 'popular' ||
    styleLower === 'folk' ||
    IRAQI_POETRY_TYPE_VALUES.has(style) ||
    style.includes('شعبي') ||
    style.includes('أبوذية') ||
    style.includes('ابوذية') ||
    style.includes('دارمي') ||
    style.includes('زهيري') ||
    style.includes('نصاوي') ||
    style.includes('عتابة') ||
    era.includes('الشعر الشعبي');
  return isFolk
    ? { categorySlug: 'iraqi-popular-poetry', specialty: 'الشعر الشعبي العراقي' }
    : { categorySlug: 'poetry', specialty: 'الشعر الفصيح' };
}

function parsePublishStatus(v: unknown, defaultStatus: BotPublishStatus = 'draft'): BotPublishStatus {
  const s = asStr(v).toLowerCase();
  if (s === 'published' || s === 'active' || s === 'public' || s === 'منشور') return 'published';
  if (s === 'draft' || s === 'review' || s === 'in_review' || s === 'pending' || s === 'مسودة') {
    return 'draft';
  }
  return defaultStatus;
}

function mapMediaEntry(
  raw: unknown,
  fallbackAlt: string,
  path: string,
  issues: BotValidationIssue[]
): BotPoetMedia | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      const mapped = mapMediaEntry(raw[i], fallbackAlt, `${path}[${i}]`, issues);
      if (mapped) return mapped;
    }
    return null;
  }
  if (typeof raw === 'string') {
    const url = raw.trim();
    if (!url) return null;
    if (!isSafeHttpUrl(url)) {
      issues.push({
        path,
        field: 'media.url',
        message: 'رابط الصورة غير آمن أو غير صالح وتم تجاهله دون رفض الشاعر أو القصائد.',
        fixHint: 'استخدم رابط https:// أو http:// عاماً، أو اتركه فارغاً وارفع الصورة من لوحة الإدارة.',
        severity: 'warning',
      });
      return null;
    }
    return { type: 'image', url, mediaId: null, alt: fallbackAlt };
  }
  if (typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const type = asStr(o.type) || 'image';
    const rawUrl = asStr(o.url);
    const mediaId = asStr(o.mediaId || o.media_id || o.id) || null;
    const alt = asStr(o.alt) || fallbackAlt;
    if (rawUrl && !isSafeHttpUrl(rawUrl)) {
      issues.push({
        path: `${path}.url`,
        field: 'media.url',
        message: 'رابط الصورة غير آمن أو غير صالح وتم تجاهله دون رفض الشاعر أو القصائد.',
        fixHint: 'استخدم رابط https:// عاماً أو ارفع الصورة لاحقاً من تخزين المجلة.',
        severity: 'warning',
      });
      return mediaId ? { type, url: null, mediaId, alt } : null;
    }
    if (!rawUrl && !mediaId) return null;
    return { type, url: rawUrl || null, mediaId, alt };
  }
  return null;
}

export async function parseAndValidateBotPayload(
  rawPayload: unknown,
  options: { defaultStatus?: BotPublishStatus } = {}
): Promise<BotParseResult> {
  const defaultStatus = options.defaultStatus || 'draft';
  const issues: BotValidationIssue[] = [];

  const fail = (message: string, path = '$', field?: string, fixHint?: string): BotParseResult => {
    issues.push({ path, field, message, fixHint, severity: 'error' });
    const errors = issues.filter((i) => i.severity === 'error');
    const warnings = issues.filter((i) => i.severity === 'warning');
    return {
      ok: false,
      collections: [],
      issues,
      errors,
      warnings,
      summary: {
        poetsCount: 0,
        poemsCount: 0,
        skippedPoemsCount: 0,
        fromKnowledgeCount: 0,
        sourcesCount: 0,
        mediaCount: 0,
        errorCount: errors.length,
        warningCount: warnings.length,
      },
    };
  };

  const unwrapped = unwrapBotPayload(rawPayload);
  if (!unwrapped.ok) {
    return fail(
      unwrapped.error,
      '$.payload',
      'payload',
      'تأكّد من إرسال كائن JSON صالح بصيغة { format, type, poet, poems }.'
    );
  }
  const payload = unwrapped.data;

  if (!payload || typeof payload !== 'object') {
    return fail(
      'البيانات المرسلة يجب أن تكون كائن JSON أو مصفوفة صالحة.',
      '$',
      'root',
      'أرسل ملف JSON بصيغة { format, type, poet, poems } أو { poets: [...] }.'
    );
  }

  let entries: Array<{
    obj: Record<string, unknown>;
    path: string;
    format: string;
    type: string;
    rootWarning: string;
  }> = [];

  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return fail('المصفوفة فارغة.', '$', 'root', 'أضف كائناً واحداً على الأقل للشاعر والقصائد.');
    }
    entries = payload
      .map((item, idx) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          issues.push({
            path: `[${idx}]`,
            field: 'item',
            message: 'العنصر ليس كائناً صالحاً وتم تخطيه.',
            fixHint: 'يجب أن يكون كل عنصر كائناً بصيغة { poet, poems }.',
            severity: 'error',
          });
          return null;
        }
        const o = item as Record<string, unknown>;
        return {
          obj: o,
          path: `[${idx}]`,
          format: asStr(o.format) || 'مجلة المساحة',
          type: asStr(o.type) || 'poetry_collection',
          rootWarning: formatWarningValue(o.warning ?? o.warnings),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  } else {
    const root = payload as Record<string, unknown>;
    const rootFormat = asStr(root.format) || 'مجلة المساحة';
    const rootType = asStr(root.type) || 'poetry_collection';
    const rootWarning = formatWarningValue(root.warning ?? root.warnings);

    if (Array.isArray(root.poets)) {
      entries = root.poets
        .map((item, idx) => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            issues.push({
              path: `poets[${idx}]`,
              field: 'poets',
              message: 'عنصر الشاعر غير صالح وتم تخطيه.',
              fixHint: 'يجب أن يكون كل عنصر في poets كائناً يحتوي على name أو poet.',
              severity: 'error',
            });
            return null;
          }
          const o = item as Record<string, unknown>;
          return {
            obj: o.poet && typeof o.poet === 'object' ? o : { poet: o, poems: o.poems, media: o.media, warning: o.warning },
            path: `poets[${idx}]`,
            format: asStr(o.format) || rootFormat,
            type: asStr(o.type) || rootType,
            rootWarning: formatWarningValue(o.warning ?? o.warnings) || rootWarning,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
    } else if (root.poet && typeof root.poet === 'object' && !Array.isArray(root.poet)) {
      entries = [{ obj: root, path: '$', format: rootFormat, type: rootType, rootWarning }];
    } else if (asStr(root.name || root.full_name || root.fullName)) {
      entries = [
        {
          obj: {
            ...root,
            poet: root,
            poems: Array.isArray(root.poems) ? root.poems : [],
            media: root.media,
          },
          path: '$',
          format: rootFormat,
          type: rootType,
          rootWarning,
        },
      ];
    } else {
      return fail(
        'البنية غير مدعومة. يجب إرسال { format, type, poet, poems } أو { poets: [...] }.',
        '$',
        'poet',
        'أضف كائن poet يحتوي على حقل name على الأقل.'
      );
    }
  }

  const collections: NormalizedBotCollection[] = [];
  let skippedPoemsCount = 0;
  let fromKnowledgeCount = 0;
  const uniqueSources = new Set<string>();

  for (let i = 0; i < entries.length; i++) {
    const { obj, path: basePath, format, type, rootWarning } = entries[i];
    const poetObj =
      obj.poet && typeof obj.poet === 'object' && !Array.isArray(obj.poet)
        ? (obj.poet as Record<string, unknown>)
        : obj;
    const poetPath = obj.poet ? `${basePath}.poet` : basePath;

    const fullName = asStr(poetObj.full_name || poetObj.name || poetObj.fullName);
    if (!fullName || fullName.length < 2) {
      issues.push({
        path: `${poetPath}.name`,
        field: 'poet.name',
        message: 'اسم الشاعر مفقود أو قصير جداً.',
        fixHint: 'أدخل الاسم الكامل للشاعر (حرفان على الأقل) داخل poet.name.',
        severity: 'error',
      });
      continue;
    }

    if (rootWarning) {
      issues.push({
        path: `${basePath}.warning`,
        field: 'warning',
        message: `تنبيه من ملف البوت: ${rootWarning}`,
        severity: 'warning',
      });
    }

    const rawId = asStr(poetObj.id || poetObj.externalId);
    const slug = makeSafeSlug(asStr(poetObj.slug) || rawId || fullName, `poet-${i + 1}`);
    const sourceName = asStr(poetObj.source || obj.source || obj.source_name || obj.sourceName) || 'telegram_bot';
    const sourceRef =
      asStr(poetObj.source_ref || poetObj.sourceRef) ||
      (rawId ? `bot-poet:${rawId}` : `bot-poet:${slug}`);

    const birthYear = asStr(poetObj.birthYear ?? poetObj.birth_year ?? poetObj.birth_info);
    const deathYear = asStr(poetObj.deathYear ?? poetObj.death_year ?? poetObj.death_info);
    const birthPlace = asStr(poetObj.birthPlace ?? poetObj.birth_place);
    const deathPlace = asStr(poetObj.deathPlace ?? poetObj.death_place);
    const nationality = asStr(poetObj.nationality);
    const country = asStr(poetObj.country) || nationality || 'غير محدد';
    const era = asStr(poetObj.era) || 'غير محدد';
    const poeticSchool = asStr(poetObj.school || poetObj.poetic_school);
    const literaryBiography = asStr(poetObj.biography || poetObj.literary_biography || poetObj.bio);
    const shortBio =
      asStr(poetObj.short_bio || poetObj.shortBio) ||
      (literaryBiography ? literaryBiography.slice(0, 240) : '');
    const poetMedia = mapMediaEntry(
      poetObj.media ?? poetObj.image ?? poetObj.avatar_url,
      `صورة ${fullName}`,
      `${poetPath}.media`,
      issues
    );

    const notableSet = new Set<string>();
    for (const field of [poetObj.notable_works, poetObj.diwans]) {
      if (Array.isArray(field)) {
        for (const item of field) {
          const d =
            typeof item === 'string'
              ? item.trim()
              : item && typeof item === 'object'
                ? asStr((item as Record<string, unknown>).title || (item as Record<string, unknown>).name)
                : '';
          if (d) notableSet.add(d);
        }
      }
    }

    const extraInfo: Record<string, string> = {};
    if (poetObj.extra_info && typeof poetObj.extra_info === 'object' && !Array.isArray(poetObj.extra_info)) {
      for (const [k, v] of Object.entries(poetObj.extra_info as Record<string, unknown>)) {
        const sv = serializeExtraValue(v);
        if (sv) extraInfo[k] = sv;
      }
    }
    collectExtraFields(poetObj, KNOWN_POET_KEYS, extraInfo);

    const collectionExtraMeta: Record<string, string> = {};
    collectExtraFields(obj, KNOWN_ROOT_KEYS, collectionExtraMeta);

    if (birthPlace) extraInfo.birthPlace = birthPlace;
    if (deathPlace) extraInfo.deathPlace = deathPlace;
    if (nationality) extraInfo.nationality = nationality;
    if (rawId) extraInfo.externalId = rawId;
    if (format) extraInfo.importFormat = format;
    if (type) extraInfo.importType = type;
    if (rootWarning) extraInfo.importWarning = rootWarning;
    extraInfo.importSource = sourceName;
    if (poetMedia) {
      if (poetMedia.type) extraInfo.mediaType = poetMedia.type;
      if (poetMedia.mediaId) extraInfo.mediaId = poetMedia.mediaId;
      if (poetMedia.alt) extraInfo.mediaAlt = poetMedia.alt;
      if (poetMedia.url) extraInfo.mediaUrl = poetMedia.url;
    }

    // Treat `poems: null` or `poems: undefined` cleanly as an empty list instead of HTTP 422
    const rawPoems = Array.isArray(obj.poems) ? obj.poems : [];
    if (obj.poems !== undefined && obj.poems !== null && !Array.isArray(obj.poems)) {
      issues.push({
        path: `${basePath}.poems`,
        field: 'poems',
        message: 'حقل poems ليس مصفوفة — سيتم استيراد ملف الشاعر فقط دون إسقاط العملية.',
        fixHint: 'أرسل poems كمصفوفة [] من القصائد.',
        severity: 'warning',
      });
    }

    const poems: NormalizedBotPoem[] = [];
    const seenInPoet = new Set<string>();

    for (let j = 0; j < rawPoems.length; j++) {
      const pmPath = `${basePath}.poems[${j}]`;
      const rawPm = rawPoems[j];
      if (!rawPm || typeof rawPm !== 'object' || Array.isArray(rawPm)) {
        skippedPoemsCount += 1;
        issues.push({
          path: pmPath,
          field: 'poems[]',
          poemIndex: j,
          message: `عنصر القصيدة رقم ${j + 1} غير صالح (ليس كائن JSON) وتم تخطيه دون رفض باقي الملف.`,
          fixHint: 'يجب أن تكون كل قصيدة كائناً يحتوي على title و text/rawText/lines.',
          severity: 'warning',
        });
        continue;
      }
      const pm = rawPm as Record<string, unknown>;
      const title = asStr(pm.title || pm.name);
      if (!title || title.length < 2) {
        skippedPoemsCount += 1;
        issues.push({
          path: `${pmPath}.title`,
          field: 'poems[].title',
          poemIndex: j,
          message: `عنوان القصيدة رقم ${j + 1} مفقود أو قصير جداً — تم تخطيها واستكمال بقية القصائد.`,
          fixHint: 'أضف عنواناً لا يقل عن حرفين داخل title.',
          severity: 'warning',
        });
        continue;
      }

      // Pick first NON-EMPTY text candidate so `rawText: ""` never shadows `text` or `lines`
      const rawText = extractFirstNonEmptyPoemText(pm);
      if (!rawText.trim()) {
        issues.push({
          path: `${pmPath}.text`,
          field: 'poems[].text',
          poemIndex: j,
          message: `نص القصيدة «${title}» فارغ — ستُحفظ البيانات الوصفية كمسودة.`,
          severity: 'warning',
        });
      }
      const lines = extractPoemLines(pm, rawText);

      const poemSourceUrl = asStr(pm.sourceUrl || pm.source_url || pm.internal_source_url);
      let safePoemSourceUrl = '';
      if (poemSourceUrl) {
        if (isSafeHttpUrl(poemSourceUrl)) {
          safePoemSourceUrl = poemSourceUrl;
          uniqueSources.add(poemSourceUrl);
        } else {
          issues.push({
            path: `${pmPath}.sourceUrl`,
            field: 'poems[].sourceUrl',
            poemIndex: j,
            message: `رابط مصدر القصيدة «${title}» غير آمن أو غير صالح وتم تجاهله دون رفض القصيدة.`,
            fixHint: 'استخدم رابط https:// أو http:// عاماً.',
            severity: 'warning',
          });
        }
      }

      const rawPmId = asStr(pm.id || pm.externalId);
      const pmSlug = makeSafeSlug(
        asStr(pm.slug) || (rawPmId ? `poem-${rawPmId}` : `${slug}-${title}`),
        `poem-${i + 1}-${j + 1}`
      );
      const pmSourceName = asStr(pm.source || pm.source_name || pm.sourceName) || sourceName;
      const pmSourceRef =
        asStr(pm.source_ref || pm.sourceRef) ||
        (rawPmId ? `bot-poem:${rawPmId}` : `bot-poem:${pmSlug}`);
      const diwan = asStr(pm.diwan || pm.diwan_or_source);
      if (diwan) notableSet.add(diwan);

      const pmEra = asStr(pm.era) || era;
      const rawType = asStr(pm.type);
      const rawStyleInput = asStr(pm.style || pm.poetry_type || pm.poemType || rawType);
      const mappedStyle = mapBotPoetryStyle(rawStyleInput);
      const { categorySlug, specialty } = detectCategoryAndSpecialty({
        rawCategory: asStr(pm.category_slug || pm.category),
        rawStyle: rawStyleInput || mappedStyle,
        rawEra: pmEra,
      });
      const resolvedStyle =
        categorySlug === 'iraqi-popular-poetry'
          ? mappedStyle || 'الشعر الشعبي العمودي'
          : normalizeClassicalPoetryForm(mappedStyle || 'عمودي');

      const fromKnowledge = asBool(pm.fromKnowledge ?? pm.from_knowledge);
      if (fromKnowledge) fromKnowledgeCount += 1;
      const poemWarning = formatWarningValue(pm.warning ?? pm.warnings);
      const extraMeta: Record<string, string> = {};
      collectExtraFields(pm, KNOWN_POEM_KEYS, extraMeta);
      if (fromKnowledge) extraMeta.fromKnowledge = 'true';
      if (rawType) extraMeta.rawType = rawType;
      if (poemWarning) extraMeta.warning = poemWarning;

      const fingerprint = await computePoemFingerprint(rawText);
      const dupKey = `${normalizeForSearchComparison(title)}|${fingerprint}`;
      if (fingerprint && seenInPoet.has(dupKey)) {
        skippedPoemsCount += 1;
        issues.push({
          path: pmPath,
          field: 'poems[]',
          poemIndex: j,
          message: `القصيدة «${title}» مكررة حرفياً داخل نفس الملف وتم تجاهل النسخة المكررة.`,
          severity: 'warning',
        });
        continue;
      }
      if (fingerprint) seenInPoet.add(dupKey);

      const figNested =
        pm.figure && typeof pm.figure === 'object' && !Array.isArray(pm.figure)
          ? (pm.figure as Record<string, unknown>)
          : obj.figure && typeof obj.figure === 'object' && !Array.isArray(obj.figure)
            ? (obj.figure as Record<string, unknown>)
            : null;
      const figId = asStr(pm.figure_id || pm.figureId || obj.figure_id || obj.figureId || figNested?.id);
      const figSlug = asStr(pm.figure_slug || pm.figureSlug || obj.figure_slug || obj.figureSlug || figNested?.slug);
      const figName = asStr(
        pm.figure_name ||
          pm.figureName ||
          obj.figure_name ||
          obj.figureName ||
          figNested?.full_name ||
          figNested?.name ||
          (typeof pm.figure === 'string' ? pm.figure : typeof obj.figure === 'string' ? obj.figure : '')
      );
      const figureRef =
        figId || figSlug || figName
          ? {
              ...(figId ? { id: figId } : {}),
              ...(figSlug ? { slug: figSlug } : {}),
              ...(figName ? { name: figName } : {}),
            }
          : null;

      poems.push({
        externalId: rawPmId || pmSlug,
        slug: pmSlug,
        sourceName: pmSourceName,
        sourceRef: pmSourceRef,
        sourceUrl: safePoemSourceUrl,
        title,
        rawText,
        lines,
        meter: asStr(pm.meter),
        rhyme: asStr(pm.rhyme),
        rawi: asStr(pm.rawi),
        style: resolvedStyle,
        rawType,
        purpose: asStr(pm.purpose || pm.theme) || 'عام',
        diwan,
        era: pmEra,
        categorySlug,
        specialty,
        requestedStatus: parsePublishStatus(pm.status ?? pm.publication_status, defaultStatus),
        fromKnowledge,
        warning: poemWarning,
        extraMeta,
        figureRef,
        fingerprint,
        path: pmPath,
      });
    }

    const mediaList: NormalizedBotMediaItem[] = [];
    const rawMediaCollection = Array.isArray(obj.media)
      ? obj.media
      : obj.media && typeof obj.media === 'object'
        ? [obj.media]
        : [];
    rawMediaCollection.forEach((m, mi) => {
      const parsedMedia = mapMediaEntry(m, fullName, `${basePath}.media[${mi}]`, issues);
      if (parsedMedia) {
        const role =
          m && typeof m === 'object'
            ? asStr((m as Record<string, unknown>).role) || 'attachment'
            : 'attachment';
        mediaList.push({
          type: parsedMedia.type,
          url: parsedMedia.url,
          mediaId: parsedMedia.mediaId,
          alt: parsedMedia.alt,
          role,
        });
      }
    });

    if (Object.keys(collectionExtraMeta).length > 0) {
      for (const [k, v] of Object.entries(collectionExtraMeta)) {
        if (!(k in extraInfo)) extraInfo[`file_${k}`] = v;
      }
    }
    if (mediaList.length > 0) {
      extraInfo.mediaItemsCount = String(mediaList.length);
    }

    collections.push({
      format,
      type,
      warning: rootWarning,
      extraMeta: collectionExtraMeta,
      sourceName,
      path: basePath,
      poet: {
        externalId: rawId || slug,
        slug,
        sourceName,
        sourceRef,
        fullName,
        englishName: asStr(poetObj.english_name || poetObj.englishName),
        normalizedName: normalizePoetName(fullName),
        era,
        poeticSchool,
        birthYear,
        deathYear,
        birthPlace,
        deathPlace,
        nationality,
        country,
        shortBio,
        literaryBiography,
        notableWorks: Array.from(notableSet),
        media: poetMedia,
        requestedStatus: parsePublishStatus(poetObj.status, defaultStatus),
        extraInfo,
      },
      poems,
      media: mediaList,
    });
  }

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  const poemsCount = collections.reduce((s, c) => s + c.poems.length, 0);
  const mediaCount = collections.reduce(
    (s, c) => s + c.media.length + (c.poet.media ? 1 : 0),
    0
  );

  // Partial-accept: proceed whenever at least one valid poet collection exists.
  // Invalid single poem rows or unreachable/invalid image URLs become warnings
  // instead of rejecting the entire 60-poem batch with HTTP 422.
  return {
    ok: collections.length > 0,
    collections,
    issues,
    errors,
    warnings,
    summary: {
      poetsCount: collections.length,
      poemsCount,
      skippedPoemsCount,
      fromKnowledgeCount,
      sourcesCount: uniqueSources.size,
      mediaCount,
      errorCount: errors.length,
      warningCount: warnings.length,
    },
  };
}

export function buildBotPoemSubtitle(poet: NormalizedBotPoet, poem: NormalizedBotPoem): string {
  const years =
    poet.birthYear || poet.deathYear ? `${poet.birthYear || '؟'}–${poet.deathYear || '؟'}` : '';
  const extraParts: string[] = [];
  if (poet.country && poet.country !== 'غير محدد') {
    extraParts.push(`البيئة: ${poet.country}`);
  }
  if (years) extraParts.push(`(${years})`);
  if (poem.diwan || poem.sourceName) {
    extraParts.push(`المصدر: ${poem.diwan || poem.sourceName}`);
  }
  if (poem.era && poem.era !== 'غير محدد') {
    extraParts.push(`التاريخ: ${poem.era}`);
  }
  if (poem.fromKnowledge) {
    extraParts.push('الأصل: قاعدة معرفة');
  }
  extraParts.push('الملكية: مقدّم من المحرر (user_supplied)');

  return formatPoemMetaSubtitle({
    poetName: poet.fullName,
    meter: poem.meter || undefined,
    rhyme: poem.rhyme || undefined,
    rawi: poem.rawi || undefined,
    theme: poem.purpose,
    specialty: poem.specialty,
    extraNote: extraParts.join(' · '),
  });
}

export function classifyPoetAgainstExisting(
  poet: NormalizedBotPoet,
  existingPoets: ExistingPoetRow[]
): { disposition: BotRecordDisposition; matched: ExistingPoetRow | null; reason: string } {
  const byRef = existingPoets.find(
    (p) => p.source_ref && p.source_ref.toLowerCase() === poet.sourceRef.toLowerCase()
  );
  const bySlug = existingPoets.find(
    (p) => p.slug && p.slug.toLowerCase() === poet.slug.toLowerCase()
  );
  const byName = existingPoets.find(
    (p) => normalizePoetName(p.full_name) === poet.normalizedName
  );
  const matched = byRef || bySlug || byName || null;
  if (!matched) {
    return { disposition: 'new', matched: null, reason: 'شاعر جديد.' };
  }

  // Detect meaningful metadata differences
  const diffFields: string[] = [];
  if (poet.literaryBiography && poet.literaryBiography !== (matched.literary_biography || '')) {
    diffFields.push('biography');
  }
  if (poet.era !== 'غير محدد' && poet.era !== matched.era) diffFields.push('era');
  if (poet.poeticSchool && poet.poeticSchool !== matched.poetic_school) diffFields.push('school');
  if (poet.birthYear && poet.birthYear !== matched.birth_info) diffFields.push('birthYear');
  if (poet.deathYear && poet.deathYear !== matched.death_info) diffFields.push('deathYear');
  if (poet.media?.url && poet.media.url !== (matched.avatar_url || '')) diffFields.push('avatar');

  if (diffFields.length === 0) {
    return {
      disposition: 'existing',
      matched,
      reason: `مطابق للشاعر الموجود «${matched.full_name}» دون تغييرات.`,
    };
  }
  return {
    disposition: 'needs_update',
    matched,
    reason: `الشاعر موجود («${matched.full_name}») مع حقول جديدة/مختلفة: ${diffFields.join(', ')}.`,
  };
}

export async function classifyPoemAgainstExisting(
  poem: NormalizedBotPoem,
  matchedPoetId: string | null,
  existingPoems: ExistingPoemRow[]
): Promise<{ disposition: BotRecordDisposition; matched: ExistingPoemRow | null; reason: string }> {
  const byRef = existingPoems.find(
    (p) =>
      p.source_ref &&
      p.source_ref.toLowerCase() === poem.sourceRef.toLowerCase() &&
      (!matchedPoetId || p.poet_id === matchedPoetId)
  );
  const bySlug = existingPoems.find((p) => p.slug.toLowerCase() === poem.slug.toLowerCase());

  const titleNorm = normalizeForSearchComparison(poem.title);
  const sameTitleCandidates = existingPoems.filter(
    (p) =>
      normalizeForSearchComparison(p.title) === titleNorm &&
      (!matchedPoetId || !p.poet_id || p.poet_id === matchedPoetId)
  );

  // Check exact fingerprint match under same poet first (handles distinct poems with same title!)
  let matchedByContent: ExistingPoemRow | null = null;
  if (poem.fingerprint) {
    for (const cand of sameTitleCandidates) {
      const fp = await computePoemFingerprint(cand.body_text || '');
      if (fp && fp === poem.fingerprint) {
        matchedByContent = cand;
        break;
      }
    }
  }

  const matched = byRef || bySlug || matchedByContent || null;
  if (!matched) {
    if (sameTitleCandidates.length > 0) {
      return {
        disposition: 'conflict',
        matched: sameTitleCandidates[0],
        reason: `يوجد عنوان مطابق («${poem.title}») لكن بنص مختلف — يُصنّف كتعارض للمراجعة.`,
      };
    }
    return { disposition: 'new', matched: null, reason: 'قصيدة جديدة.' };
  }

  const existingFp = await computePoemFingerprint(matched.body_text || '');
  const textDiffers = Boolean(poem.fingerprint && existingFp && poem.fingerprint !== existingFp);
  const metaDiffers =
    (poem.meter && poem.meter !== (matched.poem_meter || '')) ||
    (poem.rhyme && poem.rhyme !== (matched.poem_rhyme || '')) ||
    (poem.purpose && poem.purpose !== 'عام' && poem.purpose !== (matched.poem_purpose || ''));

  if (!textDiffers && !metaDiffers) {
    return {
      disposition: 'existing',
      matched,
      reason: `القصيدة مطابقة للسجل الموجود («${matched.title}»).`,
    };
  }
  if (textDiffers) {
    return {
      disposition: 'conflict',
      matched,
      reason: `المعرّف مطابق لكن النص مختلف عن السجل الموجود («${matched.title}») — يلزم تأكيد التحديث.`,
    };
  }
  return {
    disposition: 'needs_update',
    matched,
    reason: `القصيدة موجودة مع بيانات وصفية إضافية/محدثة.`,
  };
}
