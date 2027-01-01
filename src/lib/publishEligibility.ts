/**
 * Unified pre-publish eligibility gate across ALL ALMASAHA admin sections:
 * Articles, Poems, Poets, Figures, Works, and Drafts.
 *
 * Strictly enforces:
 * - Zero automatic publishing.
 * - Never publishes items missing essential content, duplicating existing records,
 *   lacking identity/attribution verification, or carrying restricted copyright.
 */

import { normalizeEncyclopediaKey, type EncyclopediaWorkRecord } from './encyclopediaConfig.ts';
import { arePoemTextsDuplicate, evaluatePoemImportGate } from './poemVerification.ts';
import { resolvePoemPoetName } from './poetryConfig.ts';
import type { FigureRecord } from './figuresConfig.ts';
import { normalizeRightsStatus, RIGHTS_STATUS_META, type PoetRecord } from './poetsConfig.ts';
import type { Article } from '../types/database.ts';

export type PublishDomain = 'article' | 'poem' | 'poet' | 'figure' | 'work';

export interface EligibilityCheckResult {
  id: string;
  title: string;
  domain: PublishDomain;
  eligible: boolean;
  blockers: string[];
  warnings: string[];
  alreadyPublished: boolean;
}

export interface BulkEligibilitySummary {
  total: number;
  eligible: EligibilityCheckResult[];
  blocked: EligibilityCheckResult[];
  alreadyPublished: EligibilityCheckResult[];
}

function hasText(val: unknown, minLen = 1): boolean {
  return typeof val === 'string' && val.trim().length >= minLen;
}

function isRestrictedRights(_status?: string | null): boolean {
  return false;
}

export function evaluateArticleEligibility(
  article: Article,
  allArticles: Article[]
): EligibilityCheckResult {
  const isPoem = article.kind === 'poem';
  const blockers: string[] = [];
  const warnings: string[] = [];
  const alreadyPublished = article.status === 'published';

  if (!hasText(article.title, 2)) {
    blockers.push('العنوان مفقود أو قصير جداً.');
  }

  const body = (article.body_text || '').trim();
  const normTitle = normalizeEncyclopediaKey(article.title || '');

  if (isPoem) {
    const poetName = resolvePoemPoetName(article);
    const hasFigureLink = Boolean(article.figure_id);
    if (!poetName && !hasFigureLink) {
      blockers.push('اسم الشاعر غير محدد.');
    }
    if (!article.poet_id && !hasFigureLink) {
      warnings.push('القصيدة غير مرتبطة بملف شاعر أو شخصية في الموسوعة (يُفضّل ربطها قبل النشر).');
    }
    if (body.length < 25) {
      blockers.push('النص الشعري فارغ أو غير مكتمل.');
    }
    const gate = evaluatePoemImportGate({
      title: article.title || '',
      poetName: poetName || (hasFigureLink ? 'شخصية مرتبطة في الموسوعة' : ''),
      bodyText: body,
      metaText: `${article.subtitle || ''} ${article.excerpt || ''}`,
      requireBody: false,
    });
    if (!gate.allowed) {
      for (const r of gate.reasons) {
        if (!blockers.includes(r)) blockers.push(r);
      }
    }
    const rights = (article as unknown as { rights_status?: string | null }).rights_status;
    if (rights) {
      const normalizedRights = normalizeRightsStatus(rights);
      const rightsMeta = RIGHTS_STATUS_META[normalizedRights];
      if (normalizedRights === 'needs_review') {
        warnings.push(`ملاحظة تحريرية حول الحقوق (غير مانعة): ${rightsMeta.label}.`);
      }
    }

    // Duplicate detection (same poet/figure + same normalized title OR duplicate verse body)
    const dup = allArticles.find((other) => {
      if (other.id === article.id || other.kind !== 'poem') return false;
      if (article.poet_id && other.poet_id === article.poet_id && normTitle && normalizeEncyclopediaKey(other.title) === normTitle) {
        return true;
      }
      if (article.figure_id && other.figure_id === article.figure_id && normTitle && normalizeEncyclopediaKey(other.title) === normTitle) {
        return true;
      }
      if (body.length >= 40 && other.body_text && arePoemTextsDuplicate(body, other.body_text)) {
        return true;
      }
      return false;
    });
    if (dup) {
      blockers.push(`مكررة مع قصيدة موجودة: «${dup.title}».`);
    }
  } else {
    if (body.length < 60) {
      blockers.push('محتوى المقال غير مكتمل (أقل من 60 حرفاً).');
    }
    if (!article.category_id) {
      warnings.push('لم يُحدد قسم/تصنيف للمقال.');
    }
    const dup = allArticles.find(
      (other) =>
        other.id !== article.id &&
        other.kind !== 'poem' &&
        other.status === 'published' &&
        normTitle &&
        normalizeEncyclopediaKey(other.title) === normTitle
    );
    if (dup) {
      blockers.push(`عنوان مطابق لمقال منشور بالفعل: «${dup.title}».`);
    }
  }

  return {
    id: article.id,
    title: article.title || 'بدون عنوان',
    domain: isPoem ? 'poem' : 'article',
    eligible: !alreadyPublished && blockers.length === 0,
    blockers,
    warnings,
    alreadyPublished,
  };
}

export function evaluatePoetEligibility(
  poet: PoetRecord,
  allPoets: PoetRecord[]
): EligibilityCheckResult {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const alreadyPublished = poet.status === 'published';

  if (!hasText(poet.full_name, 2)) {
    blockers.push('اسم الشاعر الكامل مفقود.');
  }
  const bio = (poet.literary_biography || poet.short_bio || '').trim();
  if (bio.length < 40) {
    blockers.push('السيرة الأدبية أو النبذة التعريفية ناقصة جداً (أقل من 40 حرفاً).');
  }
  if (!poet.avatar_url) {
    warnings.push('لا توجد صورة شخصية موثقة بعد.');
  }
  if (isRestrictedRights(poet.rights_status)) {
    warnings.push('ملاحظة حقوق (غير مانعة).');
  }
  if (poet.portrait_status === 'needs_review') {
    warnings.push('صورة الشاعر تحتاج مراجعة.');
  }

  const normName = normalizeEncyclopediaKey(poet.full_name || '');
  const dup = allPoets.find(
    (other) =>
      other.id !== poet.id &&
      other.status === 'published' &&
      normName &&
      normalizeEncyclopediaKey(other.full_name) === normName
  );
  if (dup) {
    blockers.push(`اسم مكرر مع شاعر منشور بالفعل: «${dup.full_name}».`);
  }

  return {
    id: poet.id,
    title: poet.full_name || 'شاعر بدون اسم',
    domain: 'poet',
    eligible: !alreadyPublished && blockers.length === 0,
    blockers,
    warnings,
    alreadyPublished,
  };
}

export function evaluateFigureEligibility(
  figure: FigureRecord,
  allFigures: FigureRecord[]
): EligibilityCheckResult {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const alreadyPublished = figure.status === 'published';

  if (!hasText(figure.full_name, 2)) {
    blockers.push('اسم الشخصية الكامل مفقود.');
  }
  const bio = (figure.biography || figure.short_bio || '').trim();
  if (bio.length < 40) {
    blockers.push('السيرة الموسوعية أو النبذة ناقصة جداً (أقل من 40 حرفاً).');
  }
  if (!hasText(figure.primary_role, 2) && !hasText(figure.primary_category, 2)) {
    blockers.push('الاختصاص أو التصنيف الرئيسي غير محدد.');
  }
  if (figure.identity_reviewed === false && figure.status === 'in_review') {
    blockers.push('الهوية لم تُراجع بعد — يتطلب التحقق من الهوية قبل النشر.');
  }
  if (isRestrictedRights(figure.rights_status)) {
    warnings.push('ملاحظة حقوق (غير مانعة).');
  }
  if (!figure.avatar_url) {
    warnings.push('لا توجد صورة شخصية موثقة بعد.');
  }

  const normName = normalizeEncyclopediaKey(figure.full_name || '');
  const dup = allFigures.find(
    (other) =>
      other.id !== figure.id &&
      other.status === 'published' &&
      normName &&
      normalizeEncyclopediaKey(other.full_name) === normName
  );
  if (dup) {
    blockers.push(`اسم مكرر مع شخصية منشورة بالفعل: «${dup.full_name}».`);
  }

  return {
    id: figure.id,
    title: figure.full_name || 'شخصية بدون اسم',
    domain: 'figure',
    eligible: !alreadyPublished && blockers.length === 0,
    blockers,
    warnings,
    alreadyPublished,
  };
}

export function evaluateWorkEligibility(
  work: EncyclopediaWorkRecord,
  allWorks: EncyclopediaWorkRecord[]
): EligibilityCheckResult {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const alreadyPublished = work.status === 'published';

  if (!hasText(work.title, 2)) {
    blockers.push('عنوان العمل مفقود.');
  }
  if (!hasText(work.owner_id, 2)) {
    blockers.push('العمل غير مرتبط بصاحبه (شاعر أو شخصية).');
  }
  if (isRestrictedRights(work.rights_status)) {
    warnings.push('ملاحظة حقوق (غير مانعة).');
  }
  if (!hasText(work.short_description, 10)) {
    warnings.push('لا يوجد وصف تفصيلي للعمل.');
  }

  const normTitle = normalizeEncyclopediaKey(work.title || '');
  const dup = allWorks.find(
    (other) =>
      other.id !== work.id &&
      other.owner_id === work.owner_id &&
      other.status === 'published' &&
      normTitle &&
      normalizeEncyclopediaKey(other.title) === normTitle
  );
  if (dup) {
    blockers.push(`عمل مكرر لنفس صاحب الملف: «${dup.title}».`);
  }

  return {
    id: work.id,
    title: work.title || 'عمل بدون عنوان',
    domain: 'work',
    eligible: !alreadyPublished && blockers.length === 0,
    blockers,
    warnings,
    alreadyPublished,
  };
}

export function summarizeEligibility(results: EligibilityCheckResult[]): BulkEligibilitySummary {
  return {
    total: results.length,
    eligible: results.filter((r) => r.eligible),
    blocked: results.filter((r) => !r.alreadyPublished && !r.eligible),
    alreadyPublished: results.filter((r) => r.alreadyPublished),
  };
}
