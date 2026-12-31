/**
 * Bulk JSON Importer for Poets & Poems — integrated directly with ALMASAHA's
 * existing poetry library (`src/data/poetryLibrary`), `public.poets`, and `public.articles`.
 *
 * Key guarantees:
 * - Zero changes to `src/data/poetryLibrary/*` or existing poets/poems.
 * - Zero external APIs or databases.
 * - Preserves full poem text verbatim (diacritics, line breaks, Iraqi letters گ چ ژ پ).
 * - Supports multiple poets, multiple diwans per poet, biographies, images, eras,
 *   poetry types, meters, rhymes, purposes, and sources in a single JSON file.
 * - Exact field-level validation errors with path locations (`poets[0].poems[2].title`).
 * - Duplicate detection against BOTH existing records AND items inside the same JSON file.
 * - Safe default duplicate policy: `'skip'` (never overwrites existing data unless explicitly confirmed).
 * - Chunked async execution yielding to the browser event loop so large files never freeze the UI.
 * - Per-item fault isolation: failure on one record never corrupts the library or stops the batch.
 */

import {
  formatPoemMetaSubtitle,
  IRAQI_POETRY_TYPE_VALUES,
  normalizeClassicalPoetryForm,
  type PoetrySpecialty,
} from './poetryConfig.ts';
import { normalizeForSearchComparison, slugifyPoetName, type PoetRecord } from './poetsConfig.ts';
import type { Article, Category } from '../types/database.ts';

export type BulkDuplicatePolicy = 'skip' | 'update';

export interface BulkImportValidationIssue {
  path: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface NormalizedBulkPoem {
  id: string;
  slug: string;
  sourceRef: string;
  title: string;
  text: string;
  diwan: string;
  era: string;
  type: string;
  categorySlug: 'poetry' | 'iraqi-popular-poetry';
  specialty: PoetrySpecialty;
  meter: string;
  rhyme: string;
  rawi: string;
  purpose: string;
  source: string;
  countryOrTradition: string;
  poetName: string;
  poetYears: string;
  poetId: string;
  rightsStatus: 'user_supplied';
  sources: Array<{ name: string; title: string; url?: string }>;
  path: string;
  isDuplicate: boolean;
  duplicateReason?: string;
  matchedArticleId?: string | null;
  matchedArticleSlug?: string | null;
  matchedArticlePublishedAt?: string | null;
}

export interface NormalizedBulkPoet {
  id: string;
  slug: string;
  sourceRef: string;
  name: string;
  englishName: string;
  birthYear: string;
  deathYear: string;
  yearsLabel: string;
  era: string;
  country: string;
  poeticSchool: string;
  shortBio: string;
  biography: string;
  image: string;
  diwans: string[];
  poems: NormalizedBulkPoem[];
  path: string;
  isDuplicate: boolean;
  duplicateReason?: string;
  matchedPoetId?: string | null;
  matchedPoetSlug?: string | null;
}

export interface BulkPoetryParseResult {
  ok: boolean;
  format: 'poets_envelope' | 'poets_array' | 'single_poet' | 'flat_poems' | 'invalid';
  poets: NormalizedBulkPoet[];
  issues: BulkImportValidationIssue[];
  errors: BulkImportValidationIssue[];
  warnings: BulkImportValidationIssue[];
  summary: {
    totalPoets: number;
    newPoets: number;
    duplicatePoets: number;
    totalDiwans: number;
    totalPoems: number;
    newPoems: number;
    duplicatePoems: number;
    errorCount: number;
    warningCount: number;
  };
}

export interface BulkImportProgress {
  phase: 'poets' | 'poems' | 'done';
  processed: number;
  total: number;
  currentLabel: string;
  percent: number;
}

export interface BulkImportReport {
  poetsAdded: number;
  poetsUpdated: number;
  poetsSkipped: number;
  poetsFailed: number;
  poemsAdded: number;
  poemsUpdated: number;
  poemsSkipped: number;
  poemsFailed: number;
  missingCategories: string[];
  errors: Array<{ path: string; label: string; message: string }>;
  durationMs: number;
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

function normKey(value: string): string {
  return normalizeForSearchComparison(value || '');
}

function makeSafeSlug(raw: string, fallbackPrefix: string): string {
  const cleaned = slugifyPoetName(raw);
  if (cleaned && cleaned !== 'poet') return cleaned.slice(0, 96);
  const ascii = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (ascii || fallbackPrefix).slice(0, 96);
}

function detectCategoryAndSpecialty(params: {
  rawCategory?: string;
  rawType?: string;
  rawEra?: string;
}): { categorySlug: 'poetry' | 'iraqi-popular-poetry'; specialty: PoetrySpecialty } {
  const cat = (params.rawCategory || '').trim().toLowerCase();
  const type = (params.rawType || '').trim();
  const era = (params.rawEra || '').trim();
  const isFolk =
    cat === 'iraqi-popular-poetry' ||
    cat === 'folk' ||
    cat === 'popular' ||
    IRAQI_POETRY_TYPE_VALUES.has(type) ||
    type.includes('شعبي') ||
    type.includes('أبوذية') ||
    type.includes('ابوذية') ||
    type.includes('دارمي') ||
    type.includes('زهيري') ||
    type.includes('نصاوي') ||
    type.includes('عتابة') ||
    era.includes('الشعر الشعبي');

  if (isFolk) {
    return {
      categorySlug: 'iraqi-popular-poetry',
      specialty: 'الشعر الشعبي العراقي',
    };
  }
  return {
    categorySlug: 'poetry',
    specialty: 'الشعر الفصيح',
  };
}

function extractSources(
  rawSources: unknown,
  singleSource: string,
  titleFallback: string
): Array<{ name: string; title: string; url?: string }> {
  const out: Array<{ name: string; title: string; url?: string }> = [];
  if (Array.isArray(rawSources)) {
    for (const entry of rawSources) {
      if (typeof entry === 'string' && entry.trim()) {
        out.push({ name: entry.trim(), title: titleFallback });
      } else if (entry && typeof entry === 'object') {
        const o = entry as Record<string, unknown>;
        const name = asStr(o.name || o.source);
        if (!name) continue;
        out.push({
          name,
          title: asStr(o.title) || titleFallback,
          ...(asStr(o.url) ? { url: asStr(o.url) } : {}),
        });
      }
    }
  }
  if (out.length === 0 && singleSource) {
    out.push({ name: singleSource, title: titleFallback });
  }
  return out;
}

function isValidImageUrl(raw: string): boolean {
  if (!raw) return true;
  return /^(https?:\/\/|\/|data:image\/)/i.test(raw);
}

/**
 * Parses and validates a single JSON file containing multiple poets and their poems,
 * checking duplicates against existing `public.poets` and `public.articles` records
 * as well as earlier entries inside the same file.
 */
export function parseBulkPoetryJson(
  rawJson: string,
  options: {
    existingPoets?: PoetRecord[];
    existingArticles?: Article[];
  } = {}
): BulkPoetryParseResult {
  const issues: BulkImportValidationIssue[] = [];
  const emptyResult = (format: BulkPoetryParseResult['format'] = 'invalid'): BulkPoetryParseResult => ({
    ok: false,
    format,
    poets: [],
    issues,
    errors: issues.filter((i) => i.severity === 'error'),
    warnings: issues.filter((i) => i.severity === 'warning'),
    summary: {
      totalPoets: 0,
      newPoets: 0,
      duplicatePoets: 0,
      totalDiwans: 0,
      totalPoems: 0,
      newPoems: 0,
      duplicatePoems: 0,
      errorCount: issues.filter((i) => i.severity === 'error').length,
      warningCount: issues.filter((i) => i.severity === 'warning').length,
    },
  });

  const trimmed = (rawJson || '').trim();
  if (!trimmed) {
    issues.push({ path: '$', message: 'ملف JSON فارغ.', severity: 'error' });
    return emptyResult();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'خطأ في بناء JSON';
    issues.push({ path: '$', message: `صيغة JSON غير صالحة: ${msg}`, severity: 'error' });
    return emptyResult();
  }

  let format: BulkPoetryParseResult['format'] = 'invalid';
  let rawPoetEntries: Array<{ obj: Record<string, unknown>; path: string }> = [];

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const root = parsed as Record<string, unknown>;
    if (Array.isArray(root.poets)) {
      format = 'poets_envelope';
      rawPoetEntries = root.poets
        .map((item, idx) => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            issues.push({
              path: `poets[${idx}]`,
              message: 'العنصر ليس كائناً صالحاً للشاعر.',
              severity: 'error',
            });
            return null;
          }
          return { obj: item as Record<string, unknown>, path: `poets[${idx}]` };
        })
        .filter((x): x is { obj: Record<string, unknown>; path: string } => x !== null);
    } else if (Array.isArray(root.poems)) {
      format = 'single_poet';
      const poetObj =
        root.poet && typeof root.poet === 'object' && !Array.isArray(root.poet)
          ? { ...(root.poet as Record<string, unknown>), poems: root.poems }
          : root;
      rawPoetEntries = [{ obj: poetObj, path: '$' }];
    } else {
      issues.push({
        path: '$',
        message: 'البنية غير مدعومة. يجب أن يحتوي الملف على مصفوفة "poets" أو "poems".',
        severity: 'error',
      });
      return emptyResult();
    }
  } else if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      issues.push({ path: '$', message: 'المصفوفة فارغة — لا توجد بيانات للاستيراد.', severity: 'error' });
      return emptyResult();
    }
    const looksLikePoetList = parsed.some(
      (x) =>
        x &&
        typeof x === 'object' &&
        !Array.isArray(x) &&
        (Array.isArray((x as Record<string, unknown>).poems) ||
          (x as Record<string, unknown>).poet !== undefined)
    );

    if (looksLikePoetList) {
      format = 'poets_array';
      rawPoetEntries = parsed
        .map((item, idx) => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            issues.push({
              path: `[${idx}]`,
              message: 'العنصر ليس كائناً صالحاً للشاعر.',
              severity: 'error',
            });
            return null;
          }
          const o = item as Record<string, unknown>;
          const merged =
            o.poet && typeof o.poet === 'object' && !Array.isArray(o.poet) && Array.isArray(o.poems)
              ? { ...(o.poet as Record<string, unknown>), poems: o.poems }
              : o;
          return { obj: merged, path: `[${idx}]` };
        })
        .filter((x): x is { obj: Record<string, unknown>; path: string } => x !== null);
    } else {
      // Flat array of poems — group automatically by poet name
      format = 'flat_poems';
      const grouped = new Map<string, { name: string; era: string; poems: Record<string, unknown>[] }>();
      parsed.forEach((item, idx) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          issues.push({
            path: `[${idx}]`,
            message: 'عنصر القصيدة غير صالح.',
            severity: 'error',
          });
          return;
        }
        const p = item as Record<string, unknown>;
        const pName = asStr(p.poet_name || p.poetName || p.poet) || 'شاعر غير محدد';
        const key = normKey(pName);
        if (!grouped.has(key)) {
          grouped.set(key, { name: pName, era: asStr(p.era), poems: [] });
        }
        grouped.get(key)!.poems.push(p);
      });
      rawPoetEntries = Array.from(grouped.values()).map((g, idx) => ({
        obj: { name: g.name, era: g.era, poems: g.poems },
        path: `poets[${idx}]`,
      }));
    }
  } else {
    issues.push({ path: '$', message: 'يجب أن يكون جذر ملف JSON كائناً أو مصفوفة.', severity: 'error' });
    return emptyResult();
  }

  // Build existing lookup indexes for O(1) duplicate detection on large files
  const existingPoets = options.existingPoets || [];
  const existingPoetByRef = new Map<string, PoetRecord>();
  const existingPoetBySlug = new Map<string, PoetRecord>();
  const existingPoetByName = new Map<string, PoetRecord>();
  for (const p of existingPoets) {
    if (p.source_ref) existingPoetByRef.set(normKey(p.source_ref), p);
    if (p.slug) existingPoetBySlug.set(normKey(p.slug), p);
    if (p.full_name) existingPoetByName.set(normKey(p.full_name), p);
  }

  const existingPoemBySlug = new Map<string, Article>();
  const existingPoemByRef = new Map<string, Article>();
  const existingPoemByTitlePoet = new Map<string, Article>();
  for (const a of options.existingArticles || []) {
    if (a.slug) existingPoemBySlug.set(normKey(a.slug), a);
    const ref = (a as unknown as { source_ref?: string | null }).source_ref;
    if (ref) existingPoemByRef.set(normKey(ref), a);
    if (a.kind === 'poem') {
      const poetFromSub = (a.subtitle || '').split('—')[0]?.split('·')[0]?.trim() || '';
      if (a.title) {
        existingPoemByTitlePoet.set(`${normKey(a.title)}|${normKey(poetFromSub)}`, a);
      }
    }
  }

  const seenPoetNames = new Set<string>();
  const seenPoetRefs = new Set<string>();
  const seenPoemRefs = new Set<string>();
  const seenPoemSlugs = new Set<string>();
  const seenPoemPairs = new Set<string>();

  const normalizedPoets: NormalizedBulkPoet[] = [];
  let totalDiwans = 0;

  for (let pIdx = 0; pIdx < rawPoetEntries.length; pIdx++) {
    const { obj, path: poetPath } = rawPoetEntries[pIdx];
    const name = asStr(obj.name || obj.full_name || obj.fullName);
    if (!name || name.length < 2) {
      issues.push({
        path: `${poetPath}.name`,
        message: 'اسم الشاعر مفقود أو قصير جداً.',
        severity: 'error',
      });
      continue;
    }

    const rawId = asStr(obj.id);
    const slug = makeSafeSlug(asStr(obj.slug) || rawId || name, `poet-${pIdx + 1}`);
    const sourceRef = rawId ? `bulk-poet:${rawId}` : `bulk-poet:${slug}`;
    const birthYear = asStr(obj.birthYear ?? obj.birth_year ?? obj.birth_info);
    const deathYear = asStr(obj.deathYear ?? obj.death_year ?? obj.death_info);
    const yearsLabel =
      asStr(obj.poet_years) ||
      (birthYear || deathYear ? `${birthYear || '؟'}–${deathYear || '؟'}` : '');
    const era = asStr(obj.era) || 'غير محدد';
    const country = asStr(obj.country || obj.country_or_tradition) || 'غير محدد';
    const poeticSchool = asStr(obj.poetic_school || obj.school) || '';
    const biography = asStr(obj.biography || obj.literary_biography || obj.bio);
    const shortBio =
      asStr(obj.short_bio || obj.shortBio) || (biography ? biography.slice(0, 220) : '');
    const image = asStr(obj.image || obj.avatar_url || obj.portrait);

    if (image && !isValidImageUrl(image)) {
      issues.push({
        path: `${poetPath}.image`,
        message: 'رابط الصورة غير قياسي — يُفضّل استخدام http(s) أو مسار محلي يبدأ بـ /.',
        severity: 'warning',
      });
    }

    // Collect explicit diwans list + distinct diwans from poems
    const diwanSet = new Set<string>();
    if (Array.isArray(obj.diwans)) {
      for (const d of obj.diwans) {
        const dName = typeof d === 'string' ? d.trim() : d && typeof d === 'object' ? asStr((d as Record<string, unknown>).title || (d as Record<string, unknown>).name) : '';
        if (dName) diwanSet.add(dName);
      }
    }
    if (Array.isArray(obj.notable_works)) {
      for (const w of obj.notable_works) {
        const wName = asStr(w);
        if (wName) diwanSet.add(wName);
      }
    }

    // Check poet duplicates
    const nameKey = normKey(name);
    const refKey = normKey(sourceRef);
    const slugKey = normKey(slug);
    const matchedPoet =
      existingPoetByRef.get(refKey) ||
      existingPoetBySlug.get(slugKey) ||
      existingPoetByName.get(nameKey) ||
      null;
    const isPoetDupInFile = seenPoetNames.has(nameKey) || (rawId ? seenPoetRefs.has(refKey) : false);
    const isPoetDuplicate = Boolean(matchedPoet) || isPoetDupInFile;
    const poetDuplicateReason = matchedPoet
      ? `الشاعر مسجّل مسبقاً («${matchedPoet.full_name}»)`
      : isPoetDupInFile
        ? 'الشاعر مكرر داخل نفس ملف JSON'
        : undefined;

    seenPoetNames.add(nameKey);
    seenPoetRefs.add(refKey);

    // Parse poet's poems
    const rawPoems = Array.isArray(obj.poems) ? obj.poems : [];
    if (obj.poems !== undefined && !Array.isArray(obj.poems)) {
      issues.push({
        path: `${poetPath}.poems`,
        message: 'حقل poems يجب أن يكون مصفوفة.',
        severity: 'error',
      });
    }

    const poems: NormalizedBulkPoem[] = [];
    for (let j = 0; j < rawPoems.length; j++) {
      const poemPath = `${poetPath}.poems[${j}]`;
      const rawPoem = rawPoems[j];
      if (!rawPoem || typeof rawPoem !== 'object' || Array.isArray(rawPoem)) {
        issues.push({ path: poemPath, message: 'عنصر القصيدة ليس كائناً صالحاً.', severity: 'error' });
        continue;
      }
      const pm = rawPoem as Record<string, unknown>;
      const title = asStr(pm.title || pm.name);
      const text = preservePoemText(pm.text ?? pm.body_text ?? pm.rawText ?? pm.body ?? pm.verses);

      if (!title || title.length < 2) {
        issues.push({ path: `${poemPath}.title`, message: 'عنوان القصيدة مفقود أو قصير جداً.', severity: 'error' });
        continue;
      }
      if (!text.trim()) {
        issues.push({
          path: `${poemPath}.text`,
          message: `نص القصيدة «${title}» فارغ.`,
          severity: 'warning',
        });
      }

      const rawPoemId = asStr(pm.id);
      const poemSlug = makeSafeSlug(
        asStr(pm.slug) || (rawPoemId ? `poem-${rawPoemId}` : `${slug}-${title}`),
        `poem-${pIdx + 1}-${j + 1}`
      );
      const poemSourceRef = rawPoemId ? `bulk-poem:${rawPoemId}` : `bulk-poem:${poemSlug}`;
      const diwan = asStr(pm.diwan || pm.diwan_or_source);
      if (diwan) diwanSet.add(diwan);

      const poemEra = asStr(pm.era) || era;
      const rawType = asStr(pm.type || pm.poetry_type);
      const { categorySlug, specialty } = detectCategoryAndSpecialty({
        rawCategory: asStr(pm.category_slug || pm.category),
        rawType,
        rawEra: poemEra,
      });
      const resolvedType =
        categorySlug === 'iraqi-popular-poetry'
          ? rawType || 'الشعر الشعبي العمودي'
          : normalizeClassicalPoetryForm(rawType || 'عمودي');

      const meter = asStr(pm.meter);
      const rhyme = asStr(pm.rhyme);
      const rawi = asStr(pm.rawi);
      const purpose = asStr(pm.purpose || pm.theme) || 'عام';
      const source = asStr(pm.source || pm.source_name || diwan);
      const sources = extractSources(pm.sources, source, title);

      // Check poem duplicates against existing DB and earlier entries in file
      const pRefKey = normKey(poemSourceRef);
      const pSlugKey = normKey(poemSlug);
      const pPairKey = `${normKey(title)}|${nameKey}`;
      const matchedArticle =
        existingPoemByRef.get(pRefKey) ||
        existingPoemBySlug.get(pSlugKey) ||
        existingPoemByTitlePoet.get(pPairKey) ||
        null;
      const isPoemDupInFile =
        seenPoemSlugs.has(pSlugKey) ||
        (rawPoemId ? seenPoemRefs.has(pRefKey) : false) ||
        seenPoemPairs.has(pPairKey);
      const isPoemDuplicate = Boolean(matchedArticle) || isPoemDupInFile;
      const poemDuplicateReason = matchedArticle
        ? `مكررة مع قصيدة موجودة («${matchedArticle.title}»)`
        : isPoemDupInFile
          ? 'مكررة داخل نفس ملف JSON'
          : undefined;

      seenPoemRefs.add(pRefKey);
      seenPoemSlugs.add(pSlugKey);
      seenPoemPairs.add(pPairKey);

      poems.push({
        id: rawPoemId || poemSlug,
        slug: poemSlug,
        sourceRef: poemSourceRef,
        title,
        text,
        diwan,
        era: poemEra,
        type: resolvedType,
        categorySlug,
        specialty,
        meter,
        rhyme,
        rawi,
        purpose,
        source,
        countryOrTradition: country,
        poetName: name,
        poetYears: yearsLabel,
        poetId: rawId || slug,
        rightsStatus: 'user_supplied',
        sources,
        path: poemPath,
        isDuplicate: isPoemDuplicate,
        duplicateReason: poemDuplicateReason,
        matchedArticleId: matchedArticle?.id || null,
        matchedArticleSlug: matchedArticle?.slug || null,
        matchedArticlePublishedAt: matchedArticle?.published_at || null,
      });
    }

    const diwans = Array.from(diwanSet);
    totalDiwans += diwans.length;

    normalizedPoets.push({
      id: rawId || slug,
      slug,
      sourceRef,
      name,
      englishName: asStr(obj.english_name || obj.englishName),
      birthYear,
      deathYear,
      yearsLabel,
      era,
      country,
      poeticSchool,
      shortBio,
      biography,
      image: image && isValidImageUrl(image) ? image : '',
      diwans,
      poems,
      path: poetPath,
      isDuplicate: isPoetDuplicate,
      duplicateReason: poetDuplicateReason,
      matchedPoetId: matchedPoet?.id || null,
      matchedPoetSlug: matchedPoet?.slug || null,
    });
  }

  const totalPoems = normalizedPoets.reduce((sum, p) => sum + p.poems.length, 0);
  const duplicatePoets = normalizedPoets.filter((p) => p.isDuplicate).length;
  const duplicatePoems = normalizedPoets.reduce(
    (sum, p) => sum + p.poems.filter((pm) => pm.isDuplicate).length,
    0
  );
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  return {
    ok: normalizedPoets.length > 0,
    format,
    poets: normalizedPoets,
    issues,
    errors,
    warnings,
    summary: {
      totalPoets: normalizedPoets.length,
      newPoets: normalizedPoets.length - duplicatePoets,
      duplicatePoets,
      totalDiwans,
      totalPoems,
      newPoems: totalPoems - duplicatePoems,
      duplicatePoems,
      errorCount: errors.length,
      warningCount: warnings.length,
    },
  };
}

/**
 * Formats a normalized bulk poem's `subtitle` in the exact same structure as
 * `poetryLibrary/index.ts`'s `buildPoemSubtitle` so `PoemView` & `resolvePoemPoetName`
 * work seamlessly without pulling `adminService` or batch seed files into the parser.
 */
export function buildBulkPoemSubtitle(poem: NormalizedBulkPoem): string {
  const extraParts: string[] = [];
  if (poem.countryOrTradition.trim()) {
    extraParts.push(`البيئة: ${poem.countryOrTradition.trim()}`);
  }
  if (poem.poetYears.trim()) {
    extraParts.push(`(${poem.poetYears.trim()})`);
  }
  const sourceLabel = (poem.diwan || poem.source).trim();
  if (sourceLabel) {
    extraParts.push(`المصدر: ${sourceLabel}`);
  }
  if (poem.era.trim()) {
    extraParts.push(`التاريخ: ${poem.era.trim()}`);
  }
  extraParts.push('الملكية: مقدّم من المحرر (user_supplied)');

  return formatPoemMetaSubtitle({
    poetName: poem.poetName,
    meter: poem.meter || undefined,
    rhyme: poem.rhyme || undefined,
    rawi: poem.rawi || undefined,
    theme: poem.purpose,
    specialty: poem.specialty,
    extraNote: extraParts.join(' · '),
  });
}

export interface BulkImportDependencies {
  createPoet: (payload: {
    full_name: string;
    english_name?: string;
    slug?: string;
    short_bio?: string;
    literary_biography?: string;
    era?: string;
    country?: string;
    birth_info?: string;
    death_info?: string;
    poetic_school?: string;
    notable_works?: string[];
    avatar_url?: string | null;
    status?: 'draft';
    source_name?: string | null;
    source_ref?: string | null;
    rights_status?: 'user_supplied';
    rights_note?: string | null;
    verified?: boolean;
    forceDuplicate?: boolean;
  }) => Promise<PoetRecord>;
  updatePoet: (id: string, patch: Partial<PoetRecord>) => Promise<PoetRecord>;
  savePoem: (payload: {
    id?: string;
    slug?: string;
    title: string;
    subtitle: string;
    excerpt: string;
    cover_image_url: string | null;
    cover_caption: string;
    author_id: string | null;
    category_id: string | null;
    kind: 'poem';
    poetry_type: string;
    poet_id: string | null;
    source_ref: string | null;
    rights_status: 'user_supplied';
    rights_note: string | null;
    body_text: string;
    status: 'draft';
    is_featured: boolean;
    is_editors_pick: boolean;
    is_visible: boolean;
    allow_comments: boolean;
    scheduled_at: null;
    existingPublishedAt: string | null;
    seo_title: string;
    seo_description: string;
    blocks: never[];
    actorId: string;
  }) => Promise<{ id: string }>;
}

const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Executes bulk import safely in chunks using the existing magazine storage APIs.
 * Keeps UI responsive, isolates individual errors, links every poem to its poet's ID,
 * and enforces the chosen duplicate policy (default `'skip'`).
 */
export async function executeBulkPoetryImport(params: {
  poets: NormalizedBulkPoet[];
  categories: Category[];
  actorId: string;
  duplicatePolicy: BulkDuplicatePolicy;
  allowOverwriteConfirmed?: boolean;
  deps: BulkImportDependencies;
  chunkSize?: number;
  onProgress?: (progress: BulkImportProgress) => void;
}): Promise<BulkImportReport> {
  const startedAt = Date.now();
  const effectivePolicy: BulkDuplicatePolicy =
    params.duplicatePolicy === 'update' && params.allowOverwriteConfirmed ? 'update' : 'skip';
  const chunkSize = Math.max(1, params.chunkSize || 5);

  const categoryBySlug = new Map(params.categories.map((c) => [normKey(c.slug), c]));
  const missingCategories = new Set<string>();
  const resolvedPoetIds = new Map<string, string>();
  const errors: BulkImportReport['errors'] = [];

  const totalPoems = params.poets.reduce((sum, p) => sum + p.poems.length, 0);
  const totalSteps = params.poets.length + totalPoems;
  let processed = 0;

  let poetsAdded = 0;
  let poetsUpdated = 0;
  let poetsSkipped = 0;
  let poetsFailed = 0;
  let poemsAdded = 0;
  let poemsUpdated = 0;
  let poemsSkipped = 0;
  let poemsFailed = 0;

  const emitProgress = (phase: BulkImportProgress['phase'], label: string) => {
    params.onProgress?.({
      phase,
      processed,
      total: totalSteps,
      currentLabel: label,
      percent: totalSteps > 0 ? Math.min(100, Math.round((processed / totalSteps) * 100)) : 100,
    });
  };

  // Phase 1: Create or match poets so every poem links to the exact poet_id
  for (let i = 0; i < params.poets.length; i++) {
    const poet = params.poets[i];
    emitProgress('poets', poet.name);

    try {
      if (poet.isDuplicate) {
        if (poet.matchedPoetId) {
          resolvedPoetIds.set(poet.id, poet.matchedPoetId);
          resolvedPoetIds.set(normKey(poet.name), poet.matchedPoetId);
        }
        if (effectivePolicy === 'update' && poet.matchedPoetId) {
          await params.deps.updatePoet(poet.matchedPoetId, {
            full_name: poet.name,
            english_name: poet.englishName || undefined,
            short_bio: poet.shortBio || undefined,
            literary_biography: poet.biography || undefined,
            era: poet.era,
            country: poet.country,
            birth_info: poet.birthYear || undefined,
            death_info: poet.deathYear || undefined,
            poetic_school: poet.poeticSchool || undefined,
            notable_works: poet.diwans,
            ...(poet.image ? { avatar_url: poet.image } : {}),
            rights_status: 'user_supplied',
          });
          poetsUpdated += 1;
        } else {
          poetsSkipped += 1;
        }
      } else {
        const created = await params.deps.createPoet({
          full_name: poet.name,
          english_name: poet.englishName || undefined,
          slug: poet.slug,
          short_bio: poet.shortBio,
          literary_biography: poet.biography,
          era: poet.era,
          country: poet.country,
          birth_info: poet.birthYear,
          death_info: poet.deathYear,
          poetic_school: poet.poeticSchool,
          notable_works: poet.diwans,
          avatar_url: poet.image || null,
          status: 'draft',
          source_name: 'bulk_json_import',
          source_ref: poet.sourceRef,
          rights_status: 'user_supplied',
          rights_note: 'مضاف عبر الاستيراد الجماعي JSON.',
          verified: false,
          forceDuplicate: false,
        });
        resolvedPoetIds.set(poet.id, created.id);
        resolvedPoetIds.set(normKey(poet.name), created.id);
        poetsAdded += 1;
      }
    } catch (err) {
      poetsFailed += 1;
      errors.push({
        path: poet.path,
        label: poet.name,
        message: err instanceof Error ? err.message : 'تعذّر حفظ الشاعر.',
      });
    }

    processed += 1;
    if ((i + 1) % chunkSize === 0) await yieldToEventLoop();
  }

  // Phase 2: Save poems linked to their resolved poet_id
  let poemCounter = 0;
  for (const poet of params.poets) {
    const linkedPoetId =
      resolvedPoetIds.get(poet.id) ||
      resolvedPoetIds.get(normKey(poet.name)) ||
      poet.matchedPoetId ||
      null;

    for (const poem of poet.poems) {
      emitProgress('poems', `${poem.title} — ${poet.name}`);

      try {
        if (poem.isDuplicate && !(effectivePolicy === 'update' && poem.matchedArticleId)) {
          poemsSkipped += 1;
          processed += 1;
          poemCounter += 1;
          if (poemCounter % chunkSize === 0) await yieldToEventLoop();
          continue;
        }

        const cat =
          categoryBySlug.get(normKey(poem.categorySlug)) ||
          categoryBySlug.get('poetry') ||
          null;
        if (!cat) {
          missingCategories.add(poem.categorySlug);
        }

        const subtitle = buildBulkPoemSubtitle(poem);
        const excerpt = poem.text
          .split('\n')
          .filter((l) => l.trim().length > 0)
          .slice(0, 2)
          .join('\n')
          .slice(0, 240);

        const isUpdate = effectivePolicy === 'update' && Boolean(poem.matchedArticleId);
        await params.deps.savePoem({
          ...(isUpdate && poem.matchedArticleId ? { id: poem.matchedArticleId } : {}),
          slug: isUpdate && poem.matchedArticleSlug ? poem.matchedArticleSlug : poem.slug,
          title: poem.title,
          subtitle,
          excerpt,
          cover_image_url: null,
          cover_caption: '',
          author_id: null,
          category_id: cat?.id || null,
          kind: 'poem',
          poetry_type: poem.type,
          poet_id: linkedPoetId,
          source_ref: poem.sourceRef,
          rights_status: 'user_supplied',
          rights_note: poem.source ? `المصدر: ${poem.source}` : 'مضاف عبر الاستيراد الجماعي JSON.',
          body_text: poem.text,
          status: 'draft',
          is_featured: false,
          is_editors_pick: false,
          is_visible: false,
          allow_comments: true,
          scheduled_at: null,
          existingPublishedAt: isUpdate ? poem.matchedArticlePublishedAt || null : null,
          seo_title: `${poem.title} — ${poet.name}`,
          seo_description: excerpt,
          blocks: [],
          actorId: params.actorId,
        });

        if (isUpdate) poemsUpdated += 1;
        else poemsAdded += 1;
      } catch (err) {
        poemsFailed += 1;
        errors.push({
          path: poem.path,
          label: `${poem.title} (${poet.name})`,
          message: err instanceof Error ? err.message : 'تعذّر حفظ القصيدة.',
        });
      }

      processed += 1;
      poemCounter += 1;
      if (poemCounter % chunkSize === 0) await yieldToEventLoop();
    }
  }

  emitProgress('done', 'اكتملت عملية الاستيراد.');

  return {
    poetsAdded,
    poetsUpdated,
    poetsSkipped,
    poetsFailed,
    poemsAdded,
    poemsUpdated,
    poemsSkipped,
    poemsFailed,
    missingCategories: Array.from(missingCategories),
    errors,
    durationMs: Date.now() - startedAt,
  };
}
