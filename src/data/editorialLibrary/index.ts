import { mergeSourcesBlock } from '../../lib/articleLinks';
import { fetchAdminArticles, saveArticle } from '../../services/adminService';
import type { Article, ArticleBlock, Category } from '../../types/database';
import { BATCH_01_PART_A } from './batch01PartA';
import { BATCH_01_PART_B } from './batch01PartB';
import { ARTICLE_17 } from './batch02Article17';
import { ARTICLE_18 } from './batch02Article18';
import { ARTICLE_19 } from './batch02Article19';
import { ARTICLE_20 } from './batch03Article20';
import { ARTICLE_21 } from './batch03Article21';
import { ARTICLE_22 } from './batch03Article22';
import { ARTICLE_23 } from './batch03Article23';
import { ARTICLE_24 } from './batch03Article24';
import { ARTICLE_25 } from './batch03Article25';
import { ARTICLE_26 } from './batch03Article26';
import { ARTICLE_27 } from './batch03Article27';
import { ARTICLE_28 } from './batch03Article28';
import { ARTICLE_29 } from './batch03Article29';
import { ARTICLE_30 } from './batch03Article30';
import { ARTICLE_31 } from './batch03Article31';
import { ARTICLE_32 } from './batch04Article32';
import { ARTICLE_33 } from './batch04Article33';
import { ARTICLE_34 } from './batch04Article34';
import { ARTICLE_35 } from './batch04Article35';
import { ARTICLE_36 } from './batch04Article36';
import { ARTICLE_37 } from './batch04Article37';
import { ARTICLE_38 } from './batch04Article38';
import { ARTICLE_39 } from './batch04Article39';
import { ARTICLE_40 } from './batch04Article40';
import { ARTICLE_41 } from './batch04Article41';
import { ARTICLE_42 } from './batch04Article42';
import { ARTICLE_43 } from './batch04Article43';
import { POETRY_COLLECTION_01 } from './poetryCollection01';
import { POETRY_COLLECTION_02 } from './poetryCollection02';
import { POETRY_COLLECTION_03 } from './poetryCollection03';
import { POETRY_COLLECTION_04 } from './poetryCollection04';
import { POETRY_COLLECTION_05 } from './poetryCollection05';
import type { EditorialDraftSeed } from './types';

export type { EditorialDraftSeed } from './types';

/**
 * الدفعة الأولى من المكتبة التحريرية لمجلة المساحة (16 مادة أصلية موزّعة على الأقسام الـ 16 الحالية).
 * - لا تُنشر تلقائياً؛ تُحفظ حصراً كمسودات (status: 'draft', published_at: null).
 * - لا تُنشئ أي أقسام أو تصنيفات أو أسماء كتّاب وهمية.
 */
export const EDITORIAL_LIBRARY_BATCH_01: EditorialDraftSeed[] = [
  ...BATCH_01_PART_A,
  ...BATCH_01_PART_B,
];

/**
 * الدفعة الثانية من المكتبة التحريرية (3 مقالات مطوّلة: المواد #17–#19).
 * - كل مادة مزوّدة بغلاف فريد وصورتين تحريريتين داخل المتن ومصادر موثقة.
 * - تُحفظ حصراً كمسودات (status: 'draft', published_at: null) للمراجعة قبل النشر.
 */
export const EDITORIAL_LIBRARY_BATCH_02: EditorialDraftSeed[] = [
  ARTICLE_17,
  ARTICLE_18,
  ARTICLE_19,
];

/**
 * الدفعة الثالثة الخاصة: ملف «شخصيات عراقية وعربية» (12 مقالاً موسوعياً مطوّلاً: #20–#31).
 * - جميعها مربوطة بالقسم التحريري الجديد «شخصيات عراقية وعربية» (slug: iraqi-arab-figures).
 * - تُحفظ حصراً كمسودات (status: 'draft', published_at: null) للمراجعة قبل النشر.
 */
export const EDITORIAL_LIBRARY_BATCH_03: EditorialDraftSeed[] = [
  ARTICLE_20,
  ARTICLE_21,
  ARTICLE_22,
  ARTICLE_23,
  ARTICLE_24,
  ARTICLE_25,
  ARTICLE_26,
  ARTICLE_27,
  ARTICLE_28,
  ARTICLE_29,
  ARTICLE_30,
  ARTICLE_31,
];

/**
 * الدفعة الرابعة من المكتبة التحريرية لمجلة المساحة (12 مقالاً مطوّلاً: #32–#43).
 * - موزّعة على الأقسام الموجودة فعلياً في المشروع دون إنشاء أو تعديل أي قسم.
 * - كل مادة مزوّدة بغلاف فريد وصورتين تحريريتين داخل المتن ومصادر موثقة.
 * - تُحفظ حصراً كمسودات (status: 'draft', published_at: null) للمراجعة قبل النشر.
 */
export const EDITORIAL_LIBRARY_BATCH_04: EditorialDraftSeed[] = [
  ARTICLE_32,
  ARTICLE_33,
  ARTICLE_34,
  ARTICLE_35,
  ARTICLE_36,
  ARTICLE_37,
  ARTICLE_38,
  ARTICLE_39,
  ARTICLE_40,
  ARTICLE_41,
  ARTICLE_42,
  ARTICLE_43,
];

/**
 * المجموعة الشعرية لمجلة المساحة (25 قصيدة مختارة وموثّقة من 16 شاعراً عراقياً وعربياً).
 * - تتنوّع بين العمودي والتفعيلة والحر والشعر الشعبي العراقي وقصيدة النثر واللافتة الساخرة.
 * - تُحفظ حصراً كمسودات (status: 'draft', published_at: null) للمراجعة قبل النشر.
 * - تلتزم بالملكية الفكرية: نصوص كاملة في الملك العام (معروف الرصافي)، ومقتطفات قصيرة نقدية للأعمال المحمية.
 */
export const EDITORIAL_LIBRARY_POETRY_COLLECTION: EditorialDraftSeed[] = [
  ...POETRY_COLLECTION_01,
  ...POETRY_COLLECTION_02,
  ...POETRY_COLLECTION_03,
  ...POETRY_COLLECTION_04,
  ...POETRY_COLLECTION_05,
];

function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface BatchImportResult {
  added: number;
  skipped: number;
  failed: number;
  missingCategories: string[];
}

export async function importEditorialDraftBatch(params: {
  batch: EditorialDraftSeed[];
  categories: Category[];
  existingArticles?: Article[];
  actorId: string;
}): Promise<BatchImportResult> {
  const { batch, categories, actorId } = params;
  const existing = params.existingArticles ?? (await fetchAdminArticles());

  const existingSlugs = new Set(existing.map((a) => (a.slug ?? '').trim().toLowerCase()));
  const existingTitles = new Set(existing.map((a) => normalizeTitle(a.title ?? '')));
  const categoryBySlug = new Map(
    categories.map((c) => [c.slug.trim().toLowerCase(), c])
  );

  let added = 0;
  let skipped = 0;
  let failed = 0;
  const missingCategories = new Set<string>();

  for (const seed of batch) {
    const slugKey = seed.slug.trim().toLowerCase();
    const titleKey = normalizeTitle(seed.title);

    if (existingSlugs.has(slugKey) || existingTitles.has(titleKey)) {
      skipped += 1;
      continue;
    }

    const cat = categoryBySlug.get(seed.category_slug.trim().toLowerCase());
    if (!cat) {
      missingCategories.add(seed.category_slug);
      skipped += 1;
      continue;
    }

    const contentBlocks: ArticleBlock[] = seed.blocks.map((block, idx) => ({
      id: `${seed.slug}-blk-${idx + 1}`,
      block_order: idx,
      block_type: block.block_type,
      content: { ...block.content },
    }));

    const mergedBlocks = mergeSourcesBlock(
      contentBlocks,
      seed.sources.map((src, idx) => ({
        id: `${seed.slug}-src-${idx + 1}`,
        ...src,
      }))
    );

    try {
      await saveArticle({
        slug: seed.slug,
        title: seed.title,
        subtitle: seed.subtitle,
        excerpt: seed.excerpt,
        cover_image_url: seed.cover_image_url,
        cover_caption: seed.cover_caption,
        author_id: null,
        category_id: cat.id,
        kind: seed.kind,
        status: 'draft',
        is_featured: false,
        is_editors_pick: false,
        is_visible: true,
        allow_comments: true,
        scheduled_at: null,
        existingPublishedAt: null,
        seo_title: seed.seo_title,
        seo_description: seed.seo_description,
        blocks: mergedBlocks,
        actorId,
      });
      existingSlugs.add(slugKey);
      existingTitles.add(titleKey);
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
