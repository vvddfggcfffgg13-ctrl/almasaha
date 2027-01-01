import { formatPoemMetaSubtitle, normalizePoetrySpecialty } from '../../lib/poetryConfig';
import { fetchAdminArticles, saveArticle } from '../../services/adminService';
import type { Article, Category } from '../../types/database';
import { POETRY_BATCH_01 } from './poetryBatch01';
import { POETRY_BATCH_02 } from './poetryBatch02';
import { POETRY_BATCH_03 } from './poetryBatch03';
import { POETRY_BATCH_04 } from './poetryBatch04';
import { POETRY_BATCH_05 } from './poetryBatch05';
import type { PoemLibrarySeed } from './types';

export type { PoemLibrarySeed } from './types';

export {
  POETRY_BATCH_01,
  POETRY_BATCH_02,
  POETRY_BATCH_03,
  POETRY_BATCH_04,
  POETRY_BATCH_05,
};

/**
 * المكتبة الشعرية الكبرى لمجلة المساحة — 100 شاعر و100 قصيدة حقيقية.
 * - جميع المواد من نوع القصائد الفعلي (kind: 'poem') وليست مقالات.
 * - تُحفظ حصراً كمسودات غير مرئية للزوار (status: 'draft', published_at: null, is_visible: false).
 * - مستقلة تماماً عن المكتبة التحريرية السابقة ومجموعة الـ 25 مادة النقدية.
 */
export const POETRY_LIBRARY_100: PoemLibrarySeed[] = [
  ...POETRY_BATCH_01,
  ...POETRY_BATCH_02,
  ...POETRY_BATCH_03,
  ...POETRY_BATCH_04,
  ...POETRY_BATCH_05,
];

function normalizeKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface PoetryImportResult {
  added: number;
  skipped: number;
  failed: number;
  missingCategories: string[];
}

/**
 * يبني حقل subtitle المتوافق تماماً مع PoemView و resolvePoemPoetName
 * دون الحاجة إلى أي تعديل في مخطط قاعدة البيانات.
 */
export function buildPoemSubtitle(seed: PoemLibrarySeed): string {
  const extraParts: string[] = [];
  if (seed.country_or_tradition.trim()) {
    extraParts.push(`البيئة: ${seed.country_or_tradition.trim()}`);
  }
  if (seed.poet_years.trim()) {
    extraParts.push(`(${seed.poet_years.trim()})`);
  }
  if (seed.diwan_or_source.trim()) {
    extraParts.push(`المصدر: ${seed.diwan_or_source.trim()}`);
  }
  if (seed.year.trim()) {
    extraParts.push(`التاريخ: ${seed.year.trim()}`);
  }
  extraParts.push(`الملكية: ${seed.copyright_status.trim()}`);

  return formatPoemMetaSubtitle({
    poetName: seed.poet_name,
    meter: seed.meter,
    rhyme: seed.rhyme,
    rawi: seed.rawi,
    theme: seed.theme,
    specialty:
      normalizePoetrySpecialty(seed.specialty) ??
      (seed.category_slug === 'iraqi-popular-poetry' ? 'الشعر الشعبي العراقي' : 'الشعر الفصيح'),
    extraNote: extraParts.join(' · '),
  });
}

/**
 * يستورد دفعة من المكتبة الشعرية كمسودات قصائد حقيقية (kind: 'poem', status: 'draft', is_visible: false)
 * عبر آلية saveArticle المعتمدة في النظام الحالي، مع منع التكرار الكامل بالمعرّف (slug) وبثنائية (العنوان + الشاعر).
 */
export async function importPoetryLibraryBatch(params: {
  batch: PoemLibrarySeed[];
  categories: Category[];
  existingArticles?: Article[];
  actorId: string;
}): Promise<PoetryImportResult> {
  const { batch, categories, actorId } = params;
  const existing = params.existingArticles ?? (await fetchAdminArticles());

  const existingSlugs = new Set(existing.map((a) => normalizeKey(a.slug ?? '')));
  const existingTitlePoet = new Set(
    existing
      .filter((a) => a.kind === 'poem')
      .map((a) => `${normalizeKey(a.title ?? '')}|${normalizeKey(a.subtitle ?? '')}`)
  );
  const existingTitlesOnly = new Set(
    existing
      .filter((a) => a.kind === 'poem')
      .map((a) => normalizeKey(a.title ?? ''))
  );

  const categoryBySlug = new Map(
    categories.map((c) => [normalizeKey(c.slug), c])
  );

  let added = 0;
  let skipped = 0;
  let failed = 0;
  const missingCategories = new Set<string>();

  for (const seed of batch) {
    const slugKey = normalizeKey(seed.slug);
    const titleKey = normalizeKey(seed.title);
    const subtitle = buildPoemSubtitle(seed);
    const pairKey = `${titleKey}|${normalizeKey(subtitle)}`;

    if (
      existingSlugs.has(slugKey) ||
      existingTitlePoet.has(pairKey) ||
      existingTitlesOnly.has(titleKey)
    ) {
      skipped += 1;
      continue;
    }

    const cat = categoryBySlug.get(normalizeKey(seed.category_slug));
    if (!cat) {
      missingCategories.add(seed.category_slug);
      skipped += 1;
      continue;
    }

    try {
      await saveArticle({
        slug: seed.slug,
        title: seed.title,
        subtitle,
        excerpt: seed.excerpt,
        cover_image_url: seed.cover_image_url,
        cover_caption: seed.cover_caption,
        author_id: null,
        category_id: cat.id,
        kind: 'poem',
        poetry_type: seed.poetry_type,
        body_text: seed.body_text,
        status: 'draft',
        is_featured: false,
        is_editors_pick: false,
        is_visible: false,
        allow_comments: true,
        scheduled_at: null,
        existingPublishedAt: null,
        seo_title: seed.seo_title,
        seo_description: seed.seo_description,
        blocks: [],
        actorId,
      });

      existingSlugs.add(slugKey);
      existingTitlePoet.add(pairKey);
      existingTitlesOnly.add(titleKey);
      added += 1;
    } catch {
      failed += 1;
    }
  }

  return {
    added,
    skipped,
    failed,
    missingCategories: Array.from(missingCategories),
  };
}
