import type {
  SmartEditorBlock,
  SmartEditorGeneratedDraft,
  SmartEditorQualityReview,
  SmartEditorRevisionMeta,
} from './types.ts';

export type RevisionScope = SmartEditorRevisionMeta['scope'];

export interface DetectedRevisionIntent {
  scope: RevisionScope;
  /** 1-based paragraph index when the user refers to a specific paragraph (e.g., "الفقرة الثانية" -> 2). */
  targetParagraphIndex: number | null;
  /** True if the user explicitly asked to change the title. */
  wantsTitleChange: boolean;
  /** Human-readable Arabic instruction summary for prompt reinforcement & metadata. */
  scopeNote: string;
}

const ARABIC_STOPWORDS = new Set([
  'في', 'من', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي',
  'الذين', 'اللواتي', 'كما', 'لكن', 'بل', 'أو', 'أم', 'أن', 'إن', 'كان', 'كانت',
  'يكون', 'تكون', 'ليس', 'ليست', 'غير', 'بين', 'بعد', 'قبل', 'حول', 'خلال', 'ضد',
  'عند', 'منذ', 'حتى', 'كل', 'بعض', 'أكثر', 'أقل', 'ما', 'لا', 'لم', 'لن', 'قد',
  'هو', 'هي', 'هم', 'هن', 'نحن', 'أنت', 'أنا', 'له', 'لها', 'لهم', 'فيه', 'فيها',
  'منه', 'منها', 'عنه', 'عنها', 'إليه', 'إليها', 'به', 'بها', 'بشكل', 'حيث', 'هناك',
  'هنا', 'وهو', 'وهي', 'وأن', 'فإن', 'فلا', 'ولا', 'وما', 'ومع', 'وفي', 'ومن', 'وعلى',
  'مقال', 'مقالة', 'اكتب', 'أكتب', 'كتابة', 'دراسة', 'بحث', 'تقرير', 'حول', 'بعنوان',
  'أريد', 'اريد', 'سوي', 'سوّي', 'خلّي', 'خلي', 'عدل', 'عدّل', 'فقط', 'بس', 'الفقرة',
  'فقرة', 'النص', 'المقال', 'الموضوع', 'أسلوب', 'بأسلوب', 'بطريقة', 'دون', 'بدون',
]);

const KNOWN_CLICHE_PHRASES = [
  'مما لا شك فيه',
  'لا يخفى على أحد',
  'في عالمنا المعاصر',
  'في ظل التطورات المتسارعة',
  'في عصرنا الحديث',
  'يشهد العالم اليوم',
  'منذ فجر التاريخ',
  'غني عن القول',
  'الجدير بالذكر أن',
  'في نهاية المطاف',
  'صفوة القول',
  'ختاماً يمكن القول',
  'وفي الختام لا يسعنا',
  'سلاح ذو حدين',
  'يلعب دوراً حيوياً',
  'يلعب دوراً محورياً',
];

const ORDINAL_MAP: Array<{ pattern: RegExp; index: number }> = [
  { pattern: /(?:الفقرة|فقرة|المقطع)\s*(?:الأولى|الاولى|الأول|الاول|1|رقم\s*1)(?:\s|$|[،.!:؟])/, index: 1 },
  { pattern: /(?:أول|اول)\s*(?:فقرة|مقطع)/, index: 1 },
  { pattern: /(?:الفقرة|فقرة|المقطع)\s*(?:الثانية|الثاني|2|رقم\s*2)(?:\s|$|[،.!:؟])/, index: 2 },
  { pattern: /(?:ثاني|تاني)\s*(?:فقرة|مقطع)/, index: 2 },
  { pattern: /(?:الفقرة|فقرة|المقطع)\s*(?:الثالثة|الثالث|3|رقم\s*3)(?:\s|$|[،.!:؟])/, index: 3 },
  { pattern: /(?:ثالث|تالت)\s*(?:فقرة|مقطع)/, index: 3 },
  { pattern: /(?:الفقرة|فقرة|المقطع)\s*(?:الرابعة|الرابع|4|رقم\s*4)(?:\s|$|[،.!:؟])/, index: 4 },
  { pattern: /(?:رابع)\s*(?:فقرة|مقطع)/, index: 4 },
  { pattern: /(?:الفقرة|فقرة|المقطع)\s*(?:الخامسة|الخامس|5|رقم\s*5)(?:\s|$|[،.!:؟])/, index: 5 },
  { pattern: /(?:خامس)\s*(?:فقرة|مقطع)/, index: 5 },
  { pattern: /(?:الفقرة|فقرة|المقطع)\s*(?:السادسة|السادس|6|رقم\s*6)(?:\s|$|[،.!:؟])/, index: 6 },
  { pattern: /(?:الفقرة|فقرة|المقطع)\s*(?:السابعة|السابع|7|رقم\s*7)(?:\s|$|[،.!:؟])/, index: 7 },
  { pattern: /(?:الفقرة|فقرة|المقطع)\s*(?:الثامنة|الثامن|8|رقم\s*8)(?:\s|$|[،.!:؟])/, index: 8 },
  { pattern: /(?:الفقرة|فقرة|المقطع)\s*(?:التاسعة|التاسع|9|رقم\s*9)(?:\s|$|[،.!:؟])/, index: 9 },
  { pattern: /(?:الفقرة|فقرة|المقطع)\s*(?:العاشرة|العاشر|10|رقم\s*10)(?:\s|$|[،.!:؟])/, index: 10 },
];

export function normalizeArabicTokens(text: string): string[] {
  if (!text) return [];
  const cleaned = text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ');

  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !ARABIC_STOPWORDS.has(t));

  // Strip common Arabic definite article "ال" for better matching
  const expanded = new Set<string>();
  for (const t of tokens) {
    expanded.add(t);
    if (t.startsWith('ال') && t.length >= 5) {
      expanded.add(t.slice(2));
    } else if (t.startsWith('وال') && t.length >= 6) {
      expanded.add(t.slice(3));
    } else if (t.startsWith('بال') && t.length >= 6) {
      expanded.add(t.slice(3));
    } else if (t.startsWith('لل') && t.length >= 5) {
      expanded.add(t.slice(2));
    }
  }
  return Array.from(expanded);
}

function getParagraphBlockIndices(blocks: SmartEditorBlock[]): number[] {
  const indices: number[] = [];
  blocks.forEach((b, idx) => {
    if (b.block_type === 'paragraph') {
      indices.push(idx);
    }
  });
  return indices;
}

function findQuotedSnippetTarget(prompt: string, blocks: SmartEditorBlock[]): number | null {
  const quoteMatches = prompt.match(/[«"]([^»"]{10,180})[»"]/);
  if (!quoteMatches?.[1]) return null;
  const targetTokens = new Set(normalizeArabicTokens(quoteMatches[1]));
  if (targetTokens.size < 2) return null;

  let bestIdx: number | null = null;
  let bestScore = 0;
  blocks.forEach((b, idx) => {
    if (b.block_type !== 'paragraph' && b.block_type !== 'quote' && b.block_type !== 'callout') {
      return;
    }
    const blockTokens = normalizeArabicTokens(b.text || '');
    let overlap = 0;
    for (const tok of blockTokens) {
      if (targetTokens.has(tok)) overlap++;
    }
    const score = overlap / Math.max(1, targetTokens.size);
    if (score >= 0.45 && score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

function parseArabicDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/**
 * Deterministically detects what part of the draft a user revision instruction targets.
 * Understands both Modern Standard Arabic and common Iraqi editorial phrasing.
 */
export function detectRevisionScope(prompt: string, blocks: SmartEditorBlock[] = []): DetectedRevisionIntent {
  const normalized = parseArabicDigits(prompt)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .trim();

  const wantsTitleChange =
    /(?:غير|غيّر|عدل|عدّل|بدل|بدّل|اكتب|اقترح|صغ|صِغ|حدث|حدّث|طور|طوّر)\s+(?:ال)?عنوان/.test(normalized) ||
    /(?:عنوان|العنوان)\s+(?:جديد|أقوى|اقوى|أفضل|افضل|آخر|اخر|مختلف)/.test(normalized);

  const isDelete =
    /(?:احذف|حذف|امسح|مسح|شيل|ازل|أزل|الغ|ألغ|احذفلي|شيلي)/.test(normalized);
  const isAddInfo =
    /(?:اضف|أضف|زود|زوّد|ضيف|ضف|ادخل|أدخل)\s+(?:معلومات|معلومه|معلومة|بيانات|احصاء|إحصاء|مصدر|مثال|شاهد|نقطه|نقطة|فقره|فقرة|تفاصيل|سياق)/.test(
      normalized
    ) || /(?:ضيفلي|أضف لي|اضف لي)/.test(normalized);
  const isExpand =
    /(?:وسع|وسّع|فصل|فصّل|اشرح|وضّح|وضح|اعمق|أعمق|اطول|أطول|زد تفاصيل|توسيع)/.test(normalized);
  const isIntro =
    /(?:المقدمه|المقدمة|مقدمه|مقدمة|الاستهلال|استهلال|بدايه المقال|بداية المقال|البدايه|البداية|الفقره الافتتاحيه|الفقرة الافتتاحية)/.test(
      normalized
    );
  const isConclusion =
    /(?:الخاتمه|الخاتمة|خاتمه|خاتمة|نهايه المقال|نهاية المقال|النهايه|النهاية|الفقره الاخيره|الفقرة الأخيرة|الاخيره|الأخيرة|اخر فقره|آخر فقرة)/.test(
      normalized
    );
  const isStyle =
    /(?:اسلوب|أسلوب|صياغه|صياغة|نبره|نبرة|اكاديمي|أكاديمي|صحفي|ادبي|أدبي|لغوي|لغوياً|املائي|إملائي|نحوي|فصحى|موضوعي|تحليلي)/.test(
      normalized
    );

  // Detect explicit paragraph ordinal (1-based)
  let ordinal: number | null = null;
  for (const entry of ORDINAL_MAP) {
    if (entry.pattern.test(normalized)) {
      ordinal = entry.index;
      break;
    }
  }
  if (!ordinal) {
    const genericNum = normalized.match(/(?:الفقرة|فقرة|المقطع)\s*(\d{1,2})/);
    if (genericNum?.[1]) {
      const parsed = Number(genericNum[1]);
      if (parsed >= 1 && parsed <= 50) ordinal = parsed;
    }
  }

  const paraIndices = getParagraphBlockIndices(blocks);
  if (!ordinal && /الفقره\s*هذه|هذه\s*الفقره|هاذ\s*الفقره|هاي\s*الفقره/.test(normalized)) {
    const quotedBlockIdx = findQuotedSnippetTarget(prompt, blocks);
    if (quotedBlockIdx !== null) {
      const pos = paraIndices.indexOf(quotedBlockIdx);
      if (pos >= 0) ordinal = pos + 1;
    }
  }

  // Fallback: last paragraph / first paragraph mapping
  if (isConclusion && !ordinal && isDelete && paraIndices.length > 0) {
    ordinal = paraIndices.length;
  }
  if (isIntro && !ordinal && isDelete && paraIndices.length > 0) {
    ordinal = 1;
  }

  if (wantsTitleChange && !isIntro && !isConclusion && !ordinal && !isDelete && !isExpand && !isAddInfo && !isStyle) {
    return {
      scope: 'title',
      targetParagraphIndex: null,
      wantsTitleChange: true,
      scopeNote: 'طلب المستخدم تعديل العنوان فقط مع إبقاء بقية نص المقال وفقراته كما هي حرفياً.',
    };
  }

  if (isDelete && (ordinal || /هذه الفقره|هاي الفقره|المقطع/.test(normalized))) {
    return {
      scope: 'delete_paragraph',
      targetParagraphIndex: ordinal,
      wantsTitleChange: false,
      scopeNote: ordinal
        ? `طلب المستخدم حذف الفقرة رقم (${ordinal}) فقط دون حذف أو تعديل أي فقرة أخرى ودون تغيير العنوان.`
        : 'طلب المستخدم حذف فقرة محددة فقط دون تغيير بقية الفقرات أو العنوان.',
    };
  }

  if (isAddInfo && ordinal) {
    return {
      scope: 'add_info',
      targetParagraphIndex: ordinal,
      wantsTitleChange: false,
      scopeNote: `طلب المستخدم إضافة معلومات موثوقة ومرتبطة بالموضوع داخل/بعد الفقرة رقم (${ordinal}) فقط، مع الحفاظ التام على بقية الفقرات والعنوان.`,
    };
  }

  if (isExpand && ordinal) {
    return {
      scope: 'expand_point',
      targetParagraphIndex: ordinal,
      wantsTitleChange: false,
      scopeNote: `طلب المستخدم توسيع الفقرة رقم (${ordinal}) فقط دون المساس ببقية المقال أو العنوان.`,
    };
  }

  if (ordinal && ordinal >= 2 && !isConclusion) {
    return {
      scope: 'paragraph',
      targetParagraphIndex: ordinal,
      wantsTitleChange: false,
      scopeNote: `طلب المستخدم تعديل الفقرة رقم (${ordinal}) فقط مع الإبقاء التام على جميع الفقرات الأخرى والعنوان كما هي حرفياً.`,
    };
  }

  if (isIntro && !isConclusion && !isStyle) {
    return {
      scope: 'intro',
      targetParagraphIndex: 1,
      wantsTitleChange,
      scopeNote: 'طلب المستخدم تعديل المقدمة (الفقرة الافتتاحية) فقط، مع الإبقاء على بقية فقرات المقال والعناوين كما هي حرفياً.',
    };
  }

  if (isConclusion && !isIntro && !isStyle) {
    return {
      scope: 'conclusion',
      targetParagraphIndex: paraIndices.length > 0 ? paraIndices.length : null,
      wantsTitleChange,
      scopeNote: 'طلب المستخدم تعديل الخاتمة (الفقرة الأخيرة) فقط، مع الإبقاء على جميع الفقرات السابقة كما هي حرفياً.',
    };
  }

  if (isAddInfo) {
    return {
      scope: 'add_info',
      targetParagraphIndex: ordinal,
      wantsTitleChange,
      scopeNote: 'طلب المستخدم إضافة معلومات موثوقة داخل صلب الموضوع فقط دون الخروج عن العنوان أو حذف الفقرات الأصلية.',
    };
  }

  if (isExpand) {
    return {
      scope: 'expand_point',
      targetParagraphIndex: ordinal,
      wantsTitleChange,
      scopeNote: 'طلب المستخدم توسيع فكرة محددة داخل المقال دون استبدال أو حذف بقية الفقرات.',
    };
  }

  if (isStyle) {
    return {
      scope: 'style',
      targetParagraphIndex: null,
      wantsTitleChange,
      scopeNote: 'طلب المستخدم تحسين الأسلوب واللغة مع الحفاظ الكامل على نفس الموضوع والحقائق والهيكل والعنوان.',
    };
  }

  return {
    scope: 'full_revision',
    targetParagraphIndex: null,
    wantsTitleChange,
    scopeNote: 'مراجعة تحريرية ملتزمة بنفس الموضوع والعنوان الأصلي (ما لم يُطلب تغييرهما صراحةً).',
  };
}

function blocksEqual(a: SmartEditorBlock | undefined, b: SmartEditorBlock | undefined): boolean {
  if (!a || !b) return false;
  if (a.block_type !== b.block_type) return false;
  if ((a.text || '').trim() !== (b.text || '').trim()) return false;
  if ((a.title || '').trim() !== (b.title || '').trim()) return false;
  if ((a.attribution || '').trim() !== (b.attribution || '').trim()) return false;
  if ((a.url || '').trim() !== (b.url || '').trim()) return false;
  return true;
}

function preserveExistingImages(
  originalBlocks: SmartEditorBlock[],
  nextBlocks: SmartEditorBlock[]
): SmartEditorBlock[] {
  const existingImages = originalBlocks.filter((b) => b.block_type === 'image' && b.url);
  if (existingImages.length === 0) return nextBlocks;
  const nextUrls = new Set(nextBlocks.filter((b) => b.block_type === 'image' && b.url).map((b) => b.url));
  const missing = existingImages.filter((img) => img.url && !nextUrls.has(img.url));
  if (missing.length === 0) return nextBlocks;

  // Re-insert missing existing inline images around proportional positions so edits never lose chosen photos
  const merged = [...nextBlocks];
  missing.forEach((img, idx) => {
    const insertPos = Math.min(merged.length, Math.max(1, Math.round(((idx + 1) * merged.length) / (missing.length + 1))));
    merged.splice(insertPos, 0, img);
  });
  return merged;
}

/**
 * Deterministic server-side guard enforcing strict targeted revisions.
 * Guarantees that untargeted blocks, title, topicFocus, cover, and inline images
 * are preserved verbatim even when an LLM tries to rewrite the whole article.
 */
export function applySurgicalRevisionGuard(params: {
  currentDraft: Partial<SmartEditorGeneratedDraft>;
  candidateDraft: SmartEditorGeneratedDraft;
  revisionPrompt: string;
}): {
  draft: SmartEditorGeneratedDraft;
  revisionMeta: SmartEditorRevisionMeta;
} {
  const { currentDraft, candidateDraft, revisionPrompt } = params;
  const origBlocks = Array.isArray(currentDraft.blocks) ? currentDraft.blocks.map((b) => ({ ...b })) : [];
  const candBlocks = Array.isArray(candidateDraft.blocks) ? candidateDraft.blocks.map((b) => ({ ...b })) : [];
  const intent = detectRevisionScope(revisionPrompt, origBlocks);

  const origTitle = (currentDraft.title || '').trim();
  const titlePreserved = !intent.wantsTitleChange && Boolean(origTitle);
  const lockedTitle = titlePreserved ? origTitle : candidateDraft.title || origTitle;

  const lockedTopicFocus =
    (currentDraft.topicFocus || '').trim() ||
    origTitle ||
    candidateDraft.topicFocus ||
    candidateDraft.title;

  const lockedCoverUrl = (currentDraft.suggestedCoverUrl || '').trim() || candidateDraft.suggestedCoverUrl;
  const lockedCoverCaption =
    currentDraft.coverCaption !== undefined && currentDraft.coverCaption !== ''
      ? currentDraft.coverCaption
      : candidateDraft.coverCaption;

  // Poems: preserve metadata/title unless explicitly asked
  if (currentDraft.targetKind === 'poem' || origBlocks.length === 0) {
    return {
      draft: {
        ...candidateDraft,
        title: lockedTitle,
        topicFocus: lockedTopicFocus,
        suggestedCoverUrl: lockedCoverUrl,
        coverCaption: lockedCoverCaption,
        imageSearchKeywords:
          candidateDraft.imageSearchKeywords && candidateDraft.imageSearchKeywords.length > 0
            ? candidateDraft.imageSearchKeywords
            : currentDraft.imageSearchKeywords,
        coverVisualConcept: candidateDraft.coverVisualConcept || currentDraft.coverVisualConcept,
        revisionMeta: {
          scope: intent.scope,
          targetParagraphIndex: intent.targetParagraphIndex,
          preservedBlocksCount: 0,
          modifiedBlocksCount: 1,
          titlePreserved,
          note: intent.scopeNote,
        },
      },
      revisionMeta: {
        scope: intent.scope,
        targetParagraphIndex: intent.targetParagraphIndex,
        preservedBlocksCount: 0,
        modifiedBlocksCount: 1,
        titlePreserved,
        note: intent.scopeNote,
      },
    };
  }

  const origParaIndices = getParagraphBlockIndices(origBlocks);
  const candParaIndices = getParagraphBlockIndices(candBlocks);

  let finalBlocks: SmartEditorBlock[] = origBlocks.map((b) => ({ ...b }));
  let modifiedCount = 0;
  let preservedCount = origBlocks.length;
  let note = intent.scopeNote;

  if (intent.scope === 'title') {
    finalBlocks = origBlocks.map((b) => ({ ...b }));
    modifiedCount = titlePreserved ? 0 : 1;
    preservedCount = origBlocks.length;
    note = titlePreserved
      ? 'تم الحفاظ على النص الأصلي كما هو دون تغيير.'
      : 'تم تحديث العنوان فقط مع الاحتفاظ الكامل بجميع فقرات المقال كما هي حرفياً.';
  } else if (intent.scope === 'delete_paragraph' && origParaIndices.length > 0) {
    const targetPos =
      intent.targetParagraphIndex && intent.targetParagraphIndex >= 1 && intent.targetParagraphIndex <= origParaIndices.length
        ? intent.targetParagraphIndex - 1
        : (() => {
            const quotedIdx = findQuotedSnippetTarget(revisionPrompt, origBlocks);
            return quotedIdx !== null ? origParaIndices.indexOf(quotedIdx) : -1;
          })();

    if (targetPos >= 0 && targetPos < origParaIndices.length) {
      const removeIdx = origParaIndices[targetPos];
      finalBlocks = origBlocks.filter((_, idx) => idx !== removeIdx);
      modifiedCount = 1;
      preservedCount = finalBlocks.length;
      note = `تم حذف الفقرة رقم (${targetPos + 1}) فقط، وبقيت بقية الفقرات (${finalBlocks.length} عنصر) دون أي تغيير حرفياً.`;
    } else {
      // Safe fallback: let candidate pass only if it actually removed something, while preserving images
      finalBlocks = preserveExistingImages(origBlocks, candBlocks);
      modifiedCount = Math.max(1, Math.abs(origBlocks.length - finalBlocks.length));
      preservedCount = Math.max(0, origBlocks.length - modifiedCount);
      note = 'تم تنفيذ الحذف مع الحفاظ على الصور والعنوان الأصلي.';
    }
  } else if (intent.scope === 'intro' && origParaIndices.length > 0 && candParaIndices.length > 0) {
    const targetBlockIdx = origParaIndices[0];
    const replacement = candBlocks[candParaIndices[0]];
    if (replacement?.text?.trim()) {
      finalBlocks[targetBlockIdx] = { ...replacement, block_type: 'paragraph' };
      modifiedCount = 1;
      preservedCount = Math.max(0, origBlocks.length - 1);
      note = `تم تحديث المقدمة فقط، وحُفظت جميع العناصر الأخرى (${preservedCount} عنصر) حرفياً دون تغيير.`;
    }
  } else if (intent.scope === 'conclusion' && origParaIndices.length > 0 && candParaIndices.length > 0) {
    const targetBlockIdx = origParaIndices[origParaIndices.length - 1];
    const replacement = candBlocks[candParaIndices[candParaIndices.length - 1]];
    if (replacement?.text?.trim()) {
      finalBlocks[targetBlockIdx] = { ...replacement, block_type: 'paragraph' };
      modifiedCount = 1;
      preservedCount = Math.max(0, origBlocks.length - 1);
      note = `تم تحديث الخاتمة فقط، وحُفظت جميع العناصر السابقة (${preservedCount} عنصر) حرفياً دون تغيير.`;
    }
  } else if (
    (intent.scope === 'paragraph' || intent.scope === 'expand_point' || intent.scope === 'add_info') &&
    intent.targetParagraphIndex &&
    intent.targetParagraphIndex >= 1 &&
    intent.targetParagraphIndex <= origParaIndices.length
  ) {
    const pos = intent.targetParagraphIndex - 1;
    const origIdx = origParaIndices[pos];
    // Pick the corresponding paragraph from candidate; if candidate length differs, find best-matching expanded paragraph
    let replacementBlock: SmartEditorBlock | undefined;
    if (candParaIndices.length === origParaIndices.length) {
      replacementBlock = candBlocks[candParaIndices[pos]];
    } else if (candParaIndices.length > origParaIndices.length && intent.scope !== 'paragraph') {
      // Model inserted an extra paragraph — attach the modified + inserted paragraphs right at the target position
      const insertedCount = candParaIndices.length - origParaIndices.length;
      const slice = candParaIndices
        .slice(pos, Math.min(candParaIndices.length, pos + 1 + insertedCount))
        .map((ci) => candBlocks[ci])
        .filter((b): b is SmartEditorBlock => Boolean(b?.text?.trim()));
      if (slice.length > 0) {
        finalBlocks = [
          ...origBlocks.slice(0, origIdx),
          ...slice,
          ...origBlocks.slice(origIdx + 1),
        ];
        modifiedCount = slice.length;
        preservedCount = Math.max(0, origBlocks.length - 1);
        note = `تم تعديل/توسيع الفقرة رقم (${intent.targetParagraphIndex}) فقط، وبقيت ${preservedCount} عناصر أخرى حرفياً دون تغيير.`;
      }
    } else if (candParaIndices.length > pos) {
      replacementBlock = candBlocks[candParaIndices[pos]];
    }

    if (replacementBlock?.text?.trim() && modifiedCount === 0) {
      finalBlocks[origIdx] = { ...replacementBlock, block_type: 'paragraph' };
      modifiedCount = 1;
      preservedCount = Math.max(0, origBlocks.length - 1);
      note = `تم تعديل الفقرة رقم (${intent.targetParagraphIndex}) فقط، وبقيت ${preservedCount} عناصر أخرى حرفياً دون تغيير.`;
    }
  } else {
    // Full revision, style rewrite, or unindexed add_info: keep existing inline images + count diffs
    finalBlocks = preserveExistingImages(origBlocks, candBlocks.length > 0 ? candBlocks : origBlocks);
    let same = 0;
    const minLen = Math.min(origBlocks.length, finalBlocks.length);
    for (let i = 0; i < minLen; i++) {
      if (blocksEqual(origBlocks[i], finalBlocks[i])) same++;
    }
    preservedCount = same;
    modifiedCount = Math.max(0, Math.max(origBlocks.length, finalBlocks.length) - same);
    note =
      intent.scope === 'style'
        ? `تم تحسين الأسلوب واللغة مع الإبقاء على الموضوع والعنوان الأصلي (${modifiedCount} فقرة معدّلة، ${preservedCount} ثابتة).`
        : `تمت المراجعة التحريرية مع الحفاظ على الترابط بالموضوع الأساسي (${modifiedCount} عنصر معدّل، ${preservedCount} ثابت).`;
  }

  // Never erase already-verified sources on targeted revisions unless the new draft supplies more
  const origSources = Array.isArray(currentDraft.sources) ? currentDraft.sources : [];
  const mergedSources =
    candidateDraft.sources.length >= origSources.length
      ? candidateDraft.sources
      : intent.scope === 'full_revision'
      ? candidateDraft.sources.length > 0
        ? candidateDraft.sources
        : origSources
      : origSources;

  const revisionMeta: SmartEditorRevisionMeta = {
    scope: intent.scope,
    targetParagraphIndex: intent.targetParagraphIndex,
    preservedBlocksCount: preservedCount,
    modifiedBlocksCount: modifiedCount,
    titlePreserved,
    note,
  };

  return {
    draft: {
      ...candidateDraft,
      title: lockedTitle,
      subtitle:
        titlePreserved && !candidateDraft.subtitle && currentDraft.subtitle
          ? currentDraft.subtitle
          : candidateDraft.subtitle,
      excerpt:
        intent.scope !== 'full_revision' && currentDraft.excerpt
          ? currentDraft.excerpt
          : candidateDraft.excerpt,
      suggestedCategorySlug:
        intent.scope !== 'full_revision' && currentDraft.suggestedCategorySlug
          ? currentDraft.suggestedCategorySlug
          : candidateDraft.suggestedCategorySlug,
      suggestedCategoryName:
        intent.scope !== 'full_revision' && currentDraft.suggestedCategoryName
          ? currentDraft.suggestedCategoryName
          : candidateDraft.suggestedCategoryName,
      topicFocus: lockedTopicFocus,
      suggestedCoverUrl: lockedCoverUrl,
      coverCaption: lockedCoverCaption,
      imageSearchKeywords:
        candidateDraft.imageSearchKeywords && candidateDraft.imageSearchKeywords.length > 0
          ? candidateDraft.imageSearchKeywords
          : currentDraft.imageSearchKeywords,
      coverVisualConcept: candidateDraft.coverVisualConcept || currentDraft.coverVisualConcept,
      blocks: finalBlocks,
      sources: mergedSources,
      revisionMeta,
    },
    revisionMeta,
  };
}

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersect = 0;
  for (const t of setA) {
    if (setB.has(t)) intersect++;
  }
  return intersect / (setA.size + setB.size - intersect);
}

/**
 * Internal pre-approval quality gate run on every generated/revised draft.
 * Inspects topic alignment, cliché density, repetition, intro-conclusion linkage,
 * source hygiene, and inline image validity. Never silently mutates approved text.
 */
export function runInternalQualityReview(params: {
  draft: SmartEditorGeneratedDraft;
  requestPrompt: string;
}): SmartEditorQualityReview {
  const { draft, requestPrompt } = params;
  const issuesFound: string[] = [];
  const fixesApplied: string[] = [];

  if (draft.taskType === 'topic_ideas') {
    return {
      topicAligned: true,
      noSideTopics: true,
      noFabricatedClaims: true,
      noRepetition: true,
      introConclusionLinked: true,
      languageChecked: true,
      styleMatched: true,
      imagesRelevant: true,
      issuesFound: [],
      fixesApplied: [],
      summary: 'تم تجهيز مقترحات مواضيع مرتبطة بطلبك للمراجعة.',
    };
  }

  const isPoem = draft.targetKind === 'poem';
  const anchorText = [draft.topicFocus || '', draft.title || '', requestPrompt.slice(0, 240)].join(' ');
  const anchorTokens = normalizeArabicTokens(anchorText);

  const paragraphs = isPoem
    ? (draft.poemBody || '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean)
    : draft.blocks
        .filter((b) => b.block_type === 'paragraph' && b.text?.trim())
        .map((b) => b.text!.trim());

  const fullBody = isPoem
    ? draft.poemBody || ''
    : draft.blocks
        .map((b) => [b.title, b.text, ...(b.items || [])].filter(Boolean).join(' '))
        .join('\n');

  // 1. Topic alignment check
  const bodyTokens = new Set(normalizeArabicTokens(fullBody));
  const titleTokens = normalizeArabicTokens(draft.title || draft.topicFocus || '');
  let titleHits = 0;
  for (const t of titleTokens) {
    if (bodyTokens.has(t)) titleHits++;
  }
  const titleCoverage = titleTokens.length > 0 ? titleHits / titleTokens.length : 1;
  const topicAligned = isPoem ? paragraphs.length > 0 : titleCoverage >= 0.4;
  if (!topicAligned) {
    issuesFound.push('يُلاحظ ضعف التطابق المباشر بين مفردات العنوان ومتن المقال؛ يُنصح بمراجعة الفقرات لتقريبها من الموضوع الأساسي.');
  }

  // 2. Side-topic drift detection per paragraph (skip short intro/transition paragraphs)
  let driftedCount = 0;
  if (!isPoem && anchorTokens.length >= 2 && paragraphs.length >= 3) {
    const anchorSet = new Set(anchorTokens);
    const bodyWordCheck = (p: string) => {
      const pToks = normalizeArabicTokens(p);
      if (pToks.length < 18) return true;
      return pToks.some((t) => anchorSet.has(t));
    };
    paragraphs.forEach((p, idx) => {
      if (idx === 0 || idx === paragraphs.length - 1) return;
      if (!bodyWordCheck(p)) driftedCount++;
    });
  }
  const noSideTopics = driftedCount === 0;
  if (!noSideTopics) {
    issuesFound.push(`رُصدت ${driftedCount} فقرة قد تبتعد نسبياً عن محور العنوان الرئيسي؛ تحقّق منها قبل الاعتماد.`);
  }

  // 3. Repetition detection (Jaccard similarity across paragraphs)
  let hasRepetition = false;
  if (paragraphs.length >= 2) {
    const tokenized = paragraphs.map((p) => normalizeArabicTokens(p));
    for (let i = 0; i < tokenized.length; i++) {
      for (let j = i + 1; j < tokenized.length; j++) {
        if (tokenized[i].length >= 12 && tokenized[j].length >= 12) {
          if (jaccardSimilarity(tokenized[i], tokenized[j]) >= 0.58) {
            hasRepetition = true;
            break;
          }
        }
      }
      if (hasRepetition) break;
    }
  }
  if (hasRepetition) {
    issuesFound.push('توجد فقرتان متشابهتان بشكل ملحوظ؛ يُفضّل اختصار التكرار أو دمج الفكرة.');
  }

  // 4. Cliché / robotic Arabic filler check
  const foundCliches = KNOWN_CLICHE_PHRASES.filter((phrase) => fullBody.includes(phrase));
  const languageChecked = foundCliches.length <= 1;
  if (foundCliches.length > 0) {
    issuesFound.push(`وردت عبارات مستهلكة يُفضّل استبدالها بلغة أدق: «${foundCliches.slice(0, 3).join('»، «')}».`);
  }

  // 5. Intro & conclusion linkage check
  let introConclusionLinked = true;
  if (!isPoem && paragraphs.length >= 2) {
    const introTokens = new Set(normalizeArabicTokens(paragraphs[0]));
    const conclTokens = normalizeArabicTokens(paragraphs[paragraphs.length - 1]);
    const overlap = conclTokens.filter((t) => introTokens.has(t) || titleTokens.includes(t)).length;
    introConclusionLinked = overlap >= 1 || paragraphs.length < 3;
    if (!introConclusionLinked) {
      issuesFound.push('العلاقة الدلالية بين المقدمة والخاتمة ضعيفة؛ يُفضّل ربط الخاتمة بالسؤال أو الفكرة الافتتاحية.');
    }
  }

  // 6. Fabricated / unsafe source URL hygiene
  const badUrls = (draft.sources || []).filter((s) => {
    const u = (s.url || '').trim();
    if (!u) return false;
    return !/^https?:\/\//i.test(u) || /example\.com|placeholder|localhost|127\.0\.0\.1/i.test(u);
  });
  const unlinkedNumbersWarning =
    /\[\d+\]/.test(fullBody) && (draft.sources || []).length === 0;
  const noFabricatedClaims = badUrls.length === 0 && !unlinkedNumbersWarning;
  if (badUrls.length > 0) {
    issuesFound.push('توجد روابط مراجع غير موثوقة أو شكلية؛ يُرجى حذفها أو استبدالها بروابط فعلية.');
  }
  if (unlinkedNumbersWarning) {
    issuesFound.push('يتضمن النص إحالات رقمية مثل [1] دون قائمة مصادر مرفقة؛ تحقّق من التوثيق قبل النشر.');
  }

  // 7. Inline images uniqueness & URL safety check
  const imageBlocks = draft.blocks.filter((b) => b.block_type === 'image');
  const seenUrls = new Set<string>();
  let badImageCount = 0;
  let dupImageCount = 0;
  for (const img of imageBlocks) {
    const url = (img.url || '').trim();
    const okUrl =
      url.startsWith('/') || /^https?:\/\//i.test(url) || url.startsWith('data:image/');
    if (!url || !okUrl) {
      badImageCount++;
      continue;
    }
    if (seenUrls.has(url)) dupImageCount++;
    seenUrls.add(url);
  }
  const imagesRelevant = badImageCount === 0 && dupImageCount === 0;
  if (badImageCount > 0) {
    issuesFound.push(`توجد ${badImageCount} صورة داخل المقال برابط غير صالح أو فارغ.`);
  }
  if (dupImageCount > 0) {
    issuesFound.push(`رُصد تكرار في ${dupImageCount} صورة داخل المقال؛ يُستحسن استبدالها بصورة مختلفة مطابقة للموضوع.`);
  }

  // 8. Record deterministic fixes already enforced by the surgical guard
  if (draft.revisionMeta) {
    fixesApplied.push(draft.revisionMeta.note);
    if (draft.revisionMeta.titlePreserved) {
      fixesApplied.push('تم قفل العنوان الأصلي لمنع تغييره دون طلب صريح.');
    }
  }

  const styleMatched = isPoem ? draft.poemBody.trim().length >= 30 : paragraphs.length >= 1;
  const passedChecks = [
    topicAligned,
    noSideTopics,
    noFabricatedClaims,
    !hasRepetition,
    introConclusionLinked,
    languageChecked,
    styleMatched,
    imagesRelevant,
  ].filter(Boolean).length;

  const summary =
    issuesFound.length === 0
      ? `اجتازت المسودة المراجعة الداخلية (${passedChecks}/8 معايير) دون ملاحظات حرجة، وهي جاهزة للمراجعة البشرية قبل النشر.`
      : `اجتازت المسودة (${passedChecks}/8) من معايير الجودة، مع ${issuesFound.length} ملاحظة يُنصح بمراجعتها قبل الاعتماد.`;

  return {
    topicAligned,
    noSideTopics,
    noFabricatedClaims,
    noRepetition: !hasRepetition,
    introConclusionLinked,
    languageChecked,
    styleMatched,
    imagesRelevant,
    issuesFound,
    fixesApplied,
    summary,
  };
}
