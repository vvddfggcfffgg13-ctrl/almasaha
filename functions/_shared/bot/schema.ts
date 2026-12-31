/**
 * Schema mapping, validation, text fingerprinting, and Upsert classification
 * for ALMASAHA's Poetry Bot Integration API (`/api/bot/v1/*`).
 *
 * Maps the `poetry_collection` JSON format (as well as `{ poets: [...] }` and
 * `{ poet, poems }`) cleanly onto the existing Supabase schema:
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
  message: string;
  severity: 'error' | 'warning';
}

export interface BotPoetMedia {
  type: 'image';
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
  purpose: string;
  diwan: string;
  era: string;
  categorySlug: 'poetry' | 'iraqi-popular-poetry';
  specialty: PoetrySpecialty;
  requestedStatus: BotPublishStatus;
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

function asStr(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function preservePoemText(v: unknown): string {
  if (typeof v === 'string') {
    return v.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }
  if (Array.isArray(v)) {
    return v
      .map((line) => {
        if (typeof line === 'string') return line;
        if (line && typeof line === 'object') {
          const o = line as Record<string, unknown>;
          const a = asStr(o.first || o.sadr || o.hemistich1);
          const b = asStr(o.second || o.ajuz || o.hemistich2);
          return [a, b].filter(Boolean).join(' ... ');
        }
        return '';
      })
      .join('\n');
  }
  return '';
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
    host === '169.254.169.254' ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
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

function detectCategoryAndSpecialty(params: {
  rawCategory?: string;
  rawStyle?: string;
  rawEra?: string;
}): { categorySlug: 'poetry' | 'iraqi-popular-poetry'; specialty: PoetrySpecialty } {
  const cat = (params.rawCategory || '').trim().toLowerCase();
  const style = (params.rawStyle || '').trim();
  const era = (params.rawEra || '').trim();
  const isFolk =
    cat === 'iraqi-popular-poetry' ||
    cat === 'folk' ||
    cat === 'popular' ||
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
  if (s === 'published') return 'published';
  if (s === 'draft') return 'draft';
  return defaultStatus;
}

function mapMediaEntry(raw: unknown, fallbackAlt: string, path: string, issues: BotValidationIssue[]): BotPoetMedia | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const url = raw.trim();
    if (!url) return null;
    if (!isSafeHttpUrl(url)) {
      issues.push({ path, message: 'رابط الصورة غير آمن أو غير صالح.', severity: 'warning' });
      return null;
    }
    return { type: 'image', url, mediaId: null, alt: fallbackAlt };
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>;
    const rawUrl = asStr(o.url);
    const mediaId = asStr(o.mediaId || o.media_id) || null;
    const alt = asStr(o.alt) || fallbackAlt;
    if (rawUrl && !isSafeHttpUrl(rawUrl)) {
      issues.push({ path: `${path}.url`, message: 'رابط الصورة غير آمن أو غير صالح.', severity: 'warning' });
      return mediaId ? { type: 'image', url: null, mediaId, alt } : null;
    }
    if (!rawUrl && !mediaId) return null;
    return { type: 'image', url: rawUrl || null, mediaId, alt };
  }
  return null;
}

export async function parseAndValidateBotPayload(
  payload: unknown,
  options: { defaultStatus?: BotPublishStatus } = {}
): Promise<BotParseResult> {
  const defaultStatus = options.defaultStatus || 'draft';
  const issues: BotValidationIssue[] = [];

  const fail = (message: string, path = '$'): BotParseResult => {
    issues.push({ path, message, severity: 'error' });
    return {
      ok: false,
      collections: [],
      issues,
      errors: issues.filter((i) => i.severity === 'error'),
      warnings: issues.filter((i) => i.severity === 'warning'),
      summary: {
        poetsCount: 0,
        poemsCount: 0,
        mediaCount: 0,
        errorCount: issues.filter((i) => i.severity === 'error').length,
        warningCount: issues.filter((i) => i.severity === 'warning').length,
      },
    };
  };

  if (!payload || typeof payload !== 'object') {
    return fail('البيانات المرسلة يجب أن تكون كائن JSON أو مصفوفة صالحة.');
  }

  let entries: Array<{
    obj: Record<string, unknown>;
    path: string;
    format: string;
    type: string;
  }> = [];

  if (Array.isArray(payload)) {
    if (payload.length === 0) return fail('المصفوفة فارغة.');
    entries = payload
      .map((item, idx) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          issues.push({ path: `[${idx}]`, message: 'العنصر ليس كائناً صالحاً.', severity: 'error' });
          return null;
        }
        const o = item as Record<string, unknown>;
        return {
          obj: o,
          path: `[${idx}]`,
          format: asStr(o.format) || 'مجلة المساحة',
          type: asStr(o.type) || 'poetry_collection',
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  } else {
    const root = payload as Record<string, unknown>;
    const rootFormat = asStr(root.format) || 'مجلة المساحة';
    const rootType = asStr(root.type) || 'poetry_collection';
    if (Array.isArray(root.poets)) {
      entries = root.poets
        .map((item, idx) => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            issues.push({ path: `poets[${idx}]`, message: 'عنصر الشاعر غير صالح.', severity: 'error' });
            return null;
          }
          const o = item as Record<string, unknown>;
          return {
            obj: o.poet && typeof o.poet === 'object' ? o : { poet: o, poems: o.poems, media: o.media },
            path: `poets[${idx}]`,
            format: rootFormat,
            type: rootType,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
    } else if (root.poet && typeof root.poet === 'object' && !Array.isArray(root.poet)) {
      entries = [{ obj: root, path: '$', format: rootFormat, type: rootType }];
    } else if (asStr(root.name || root.full_name) && Array.isArray(root.poems)) {
      entries = [
        {
          obj: { poet: root, poems: root.poems, media: root.media },
          path: '$',
          format: rootFormat,
          type: rootType,
        },
      ];
    } else {
      return fail('البنية غير مدعومة. يجب إرسال { format, type, poet, poems } أو { poets: [...] }.');
    }
  }

  const collections: NormalizedBotCollection[] = [];

  for (let i = 0; i < entries.length; i++) {
    const { obj, path: basePath, format, type } = entries[i];
    const poetObj =
      obj.poet && typeof obj.poet === 'object' && !Array.isArray(obj.poet)
        ? (obj.poet as Record<string, unknown>)
        : obj;
    const poetPath = obj.poet ? `${basePath}.poet` : basePath;

    const fullName = asStr(poetObj.full_name || poetObj.name || poetObj.fullName);
    if (!fullName || fullName.length < 2) {
      issues.push({
        path: `${poetPath}.name`,
        message: 'اسم الشاعر مفقود أو قصير جداً.',
        severity: 'error',
      });
      continue;
    }

    const rawId = asStr(poetObj.id || poetObj.externalId);
    const slug = makeSafeSlug(asStr(poetObj.slug) || rawId || fullName, `poet-${i + 1}`);
    const sourceName = asStr(poetObj.source || obj.source) || 'telegram_bot';
    const sourceRef = asStr(poetObj.source_ref || poetObj.sourceRef) || (rawId ? `bot-poet:${rawId}` : `bot-poet:${slug}`);

    const birthYear = asStr(poetObj.birthYear ?? poetObj.birth_year ?? poetObj.birth_info);
    const deathYear = asStr(poetObj.deathYear ?? poetObj.death_year ?? poetObj.death_info);
    const birthPlace = asStr(poetObj.birthPlace ?? poetObj.birth_place);
    const deathPlace = asStr(poetObj.deathPlace ?? poetObj.death_place);
    const nationality = asStr(poetObj.nationality);
    const country = asStr(poetObj.country) || nationality || 'غير محدد';
    const era = asStr(poetObj.era) || 'غير محدد';
    const poeticSchool = asStr(poetObj.school || poetObj.poetic_school);
    const literaryBiography = asStr(poetObj.biography || poetObj.literary_biography || poetObj.bio);
    const shortBio = asStr(poetObj.short_bio || poetObj.shortBio) || (literaryBiography ? literaryBiography.slice(0, 240) : '');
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
          const d = typeof item === 'string' ? item.trim() : item && typeof item === 'object' ? asStr((item as Record<string, unknown>).title || (item as Record<string, unknown>).name) : '';
          if (d) notableSet.add(d);
        }
      }
    }

    const extraInfo: Record<string, string> = {};
    if (poetObj.extra_info && typeof poetObj.extra_info === 'object' && !Array.isArray(poetObj.extra_info)) {
      for (const [k, v] of Object.entries(poetObj.extra_info as Record<string, unknown>)) {
        const sv = asStr(v);
        if (sv) extraInfo[k] = sv;
      }
    }
    if (birthPlace) extraInfo.birthPlace = birthPlace;
    if (deathPlace) extraInfo.deathPlace = deathPlace;
    if (nationality) extraInfo.nationality = nationality;
    if (rawId) extraInfo.externalId = rawId;
    extraInfo.importSource = sourceName;

    const rawPoems = Array.isArray(obj.poems) ? obj.poems : [];
    if (obj.poems !== undefined && !Array.isArray(obj.poems)) {
      issues.push({
        path: `${basePath}.poems`,
        message: 'حقل poems يجب أن يكون مصفوفة.',
        severity: 'error',
      });
    }

    const poems: NormalizedBotPoem[] = [];
    const seenInPoet = new Set<string>();

    for (let j = 0; j < rawPoems.length; j++) {
      const pmPath = `${basePath}.poems[${j}]`;
      const rawPm = rawPoems[j];
      if (!rawPm || typeof rawPm !== 'object' || Array.isArray(rawPm)) {
        issues.push({ path: pmPath, message: 'عنصر القصيدة غير صالح.', severity: 'error' });
        continue;
      }
      const pm = rawPm as Record<string, unknown>;
      const title = asStr(pm.title || pm.name);
      if (!title || title.length < 2) {
        issues.push({ path: `${pmPath}.title`, message: 'عنوان القصيدة مفقود أو قصير جداً.', severity: 'error' });
        continue;
      }

      // Preserve original verbatim text (diacritics, line breaks, Iraqi letters گ چ ژ پ)
      const rawText = preservePoemText(pm.rawText ?? pm.text ?? pm.body_text ?? pm.body ?? pm.lines);
      if (!rawText.trim()) {
        issues.push({ path: `${pmPath}.text`, message: `نص القصيدة «${title}» فارغ.`, severity: 'warning' });
      }
      const lines = Array.isArray(pm.lines) && pm.lines.every((x) => typeof x === 'string')
        ? (pm.lines as string[])
        : rawText.split('\n');

      const poemSourceUrl = asStr(pm.sourceUrl || pm.source_url);
      if (poemSourceUrl && !isSafeHttpUrl(poemSourceUrl)) {
        issues.push({
          path: `${pmPath}.sourceUrl`,
          message: 'رابط المصدر غير آمن وتم تجاهله.',
          severity: 'warning',
        });
      }

      const rawPmId = asStr(pm.id || pm.externalId);
      const pmSlug = makeSafeSlug(asStr(pm.slug) || (rawPmId ? `poem-${rawPmId}` : `${slug}-${title}`), `poem-${i + 1}-${j + 1}`);
      const pmSourceName = asStr(pm.source || pm.source_name) || sourceName;
      const pmSourceRef =
        asStr(pm.source_ref || pm.sourceRef) ||
        (rawPmId ? `bot-poem:${rawPmId}` : `bot-poem:${pmSlug}`);
      const diwan = asStr(pm.diwan || pm.diwan_or_source);
      if (diwan) notableSet.add(diwan);

      const pmEra = asStr(pm.era) || era;
      const rawStyle = asStr(pm.style || pm.type || pm.poetry_type);
      const { categorySlug, specialty } = detectCategoryAndSpecialty({
        rawCategory: asStr(pm.category_slug || pm.category),
        rawStyle,
        rawEra: pmEra,
      });
      const resolvedStyle =
        categorySlug === 'iraqi-popular-poetry'
          ? rawStyle || 'الشعر الشعبي العمودي'
          : normalizeClassicalPoetryForm(rawStyle || 'عمودي');

      const fingerprint = await computePoemFingerprint(rawText);
      const dupKey = `${normalizeForSearchComparison(title)}|${fingerprint}`;
      if (fingerprint && seenInPoet.has(dupKey)) {
        issues.push({
          path: pmPath,
          message: `القصيدة «${title}» مكررة حرفياً داخل نفس الملف.`,
          severity: 'warning',
        });
        continue;
      }
      if (fingerprint) seenInPoet.add(dupKey);

      poems.push({
        externalId: rawPmId || pmSlug,
        slug: pmSlug,
        sourceName: pmSourceName,
        sourceRef: pmSourceRef,
        sourceUrl: poemSourceUrl && isSafeHttpUrl(poemSourceUrl) ? poemSourceUrl : '',
        title,
        rawText,
        lines,
        meter: asStr(pm.meter),
        rhyme: asStr(pm.rhyme),
        rawi: asStr(pm.rawi),
        style: resolvedStyle,
        purpose: asStr(pm.purpose || pm.theme) || 'عام',
        diwan,
        era: pmEra,
        categorySlug,
        specialty,
        requestedStatus: parsePublishStatus(pm.status, defaultStatus),
        fingerprint,
        path: pmPath,
      });
    }

    const mediaList: NormalizedBotMediaItem[] = [];
    if (Array.isArray(obj.media)) {
      obj.media.forEach((m, mi) => {
        const parsedMedia = mapMediaEntry(m, fullName, `${basePath}.media[${mi}]`, issues);
        if (parsedMedia) {
          const role = m && typeof m === 'object' ? asStr((m as Record<string, unknown>).role) || 'attachment' : 'attachment';
          mediaList.push({
            type: parsedMedia.type,
            url: parsedMedia.url,
            mediaId: parsedMedia.mediaId,
            alt: parsedMedia.alt,
            role,
          });
        }
      });
    }

    collections.push({
      format,
      type,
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

  return {
    ok: collections.length > 0 && errors.length === 0,
    collections,
    issues,
    errors,
    warnings,
    summary: {
      poetsCount: collections.length,
      poemsCount,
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
