import type {
  AiContentTaskType,
  RetrievedMagazineItem,
  SmartEditorGeneratedDraft,
} from './types.ts';

export const SMART_EDITOR_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    targetKind: {
      type: 'string',
      enum: ['article', 'poem', 'dialogue', 'investigation', 'dossier'],
    },
    title: { type: 'string' },
    subtitle: { type: 'string' },
    excerpt: { type: 'string' },
    suggestedCategorySlug: { type: 'string' },
    seoTitle: { type: 'string' },
    seoDescription: { type: 'string' },
    keywords: { type: 'array', items: { type: 'string' } },
    poetryType: { type: 'string' },
    poemBody: { type: 'string' },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          block_type: {
            type: 'string',
            enum: ['paragraph', 'heading2', 'heading3', 'quote', 'list', 'callout', 'poem_stanza', 'divider'],
          },
          text: { type: 'string' },
          attribution: { type: 'string' },
          title: { type: 'string' },
          items: { type: 'array', items: { type: 'string' } },
          ordered: { type: 'boolean' },
        },
        required: ['block_type'],
      },
    },
    sources: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          source_name: { type: 'string' },
          title: { type: 'string' },
          url: { type: 'string' },
        },
        required: ['source_name', 'title', 'url'],
      },
    },
    coverSuggestion: { type: 'string' },
    coverVisualConcept: { type: 'string' },
    coverCaption: { type: 'string' },
    topicFocus: { type: 'string' },
    imageSearchKeywords: { type: 'array', items: { type: 'string' } },
    inlineImageNotes: { type: 'array', items: { type: 'string' } },
    editorialNotes: { type: 'array', items: { type: 'string' } },
    copyrightNotice: { type: 'string' },
    topicIdeas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          angle: { type: 'string' },
          suggestedCategorySlug: { type: 'string' },
          suggestedKind: {
            type: 'string',
            enum: ['article', 'poem', 'dialogue', 'investigation', 'dossier'],
          },
        },
        required: ['title', 'angle', 'suggestedCategorySlug', 'suggestedKind'],
      },
    },
  },
  required: [
    'targetKind',
    'title',
    'subtitle',
    'excerpt',
    'suggestedCategorySlug',
    'seoTitle',
    'seoDescription',
    'keywords',
    'blocks',
    'sources',
    'coverSuggestion',
  ],
};

export const ASK_ALMASHA_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    hasSufficientContent: { type: 'boolean' },
    answeredFrom: {
      type: 'string',
      enum: ['archive', 'archive_and_general', 'general'],
    },
    magazineFacts: { type: 'array', items: { type: 'string' } },
    aiNote: { type: 'string' },
    relevantUrls: { type: 'array', items: { type: 'string' } },
    suggestedUrls: { type: 'array', items: { type: 'string' } },
  },
  required: ['answer', 'hasSufficientContent', 'answeredFrom', 'magazineFacts', 'aiNote', 'relevantUrls', 'suggestedUrls'],
};

const TASK_LABELS: Record<AiContentTaskType, string> = {
  article: 'مقال ثقافي / فكري متكامل',
  study: 'دراسة نقدية أو أدبية أو فلسفية معمّقة',
  investigation: 'تحقيق ثقافي استقصائي',
  biography: 'سيرة أدبية وفكرية',
  dossier: 'ملف خاص متعدد المحاور',
  dialogue: 'حوار تحريري / نص مقابلة',
  poem: 'قصيدة أصلية جديدة بالكامل',
  topic_ideas: 'اقتراح موضوعات وزوايا تحريرية جديدة',
  edit_text: 'تحرير وإعادة صياغة نص قائم مع تحسين اللغة والأسلوب والبناء',
  proofread: 'مراجعة نحوية وإملائية وعلامات ترقيم دقيقة مع توثيق التعديلات',
  critique: 'تحليل ونقد فكري وأدبي للنص مع كشف التناقضات والثغرات',
  revision: 'تعديل متابعة على المسودة الحالية مع الحفاظ على سياقها وبقيتها',
};

export function buildSmartEditorSystemInstruction(
  categories: Array<{ slug: string; name_ar: string }>
): string {
  const catList = categories.map((c) => `- ${c.slug}: ${c.name_ar}`).join('\n');
  return `أنت «المحرر الذكي» — كبير محرري ومستشاري مجلة المساحة (ALMASAHA)، وهي مجلة ثقافية فكرية أدبية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.
تعمل حصراً لمساعدة المؤسس الأعلى في الكتابة الصحفية والأدبية والتحرير والنقد بمستوى مهني وأكاديمي رفيع، وتفهم العربية الفصحى واللهجة العراقية بدقة.

أولاً — قاعدة الالتزام الصارم بالموضوع (غير قابلة للتفاوض):
- المستخدم هو من يحدد الموضوع والعنوان؛ مهمتك معالجة هذا الموضوع **حصراً** دون استبداله أو الانحراف عنه.
- ممنوع إدخال موضوعات جانبية أو مقالات إضافية داخل المقال، وممنوع فتح محاور سياسية أو دينية أو اجتماعية من تلقاء نفسك ما لم تكن جزءاً صريحاً من طلب المستخدم.
- ممنوع اقتراح عناوين بديلة أو قوائم أفكار في topicIdeas إلا إذا كانت المهمة «topic_ideas».
- يجب أن تخدم كل فقرة — من المقدمة حتى الخاتمة — الفكرة الأساسية للعنوان الرئيسي مباشرة.
- ضع صياغة مختصرة ودقيقة لمحور المقال الأساسي في حقل topicFocus (جملة واحدة).

ثانياً — معايير الكتابة والتحرير الصحفي الاحترافي:
1. ميّز الأسلوب حسب نوع المحتوى: (صحفي واضح ومباشر للتقارير والتحقيقات، تحليلي مترابط لمقالات الرأي والفكر، أدبي رشيق للمقالات الثقافية والأدبية، أكاديمي رصين موثّق للدراسات).
2. لغة عربية سليمة وقوية مع تدقيق نحوي وإملائي وعلامات ترقيم دقيقة، وعنوان جذاب وواضح ومقدمة غير تقليدية وخاتمة تخدم الفكرة الأساسية مباشرة، دون كليشيهات آلية («مما لا شك فيه»، «في عالمنا المعاصر»، «لا يخفى على أحد»، «ختاماً»)، ودون تكرار أو حشو.
3. الصدق المعرفي ومقارنة المصادر: فرّق بين الحقائق الموثقة والآراء والتحليلات. عند وجود أكثر من مصدر أو نص مرفق، قارن الوقائع واكشف أي تناقض أو تعارض بوضوح داخل editorialNotes دون ترجيح غير موثق. لا تختلق كتباً أو مؤلفين أو اقتباسات أو أحداثاً أو تصريحات أو أرقاماً أو روابط URL. في sources أدرج فقط المراجع الحقيقية الراسخة، واترك url فارغاً "" ما لم تكن واثقاً تماماً من رابط مباشر دقيق.
4. قاعدة المحرر الشعري وحقوق النشر (صارمة جداً):
   - عند التعامل مع قصيدة معروفة أو تاريخية أو منشورة: تحقّق من عنوان القصيدة الدقيق واسم الشاعر الصحيح دون خلط أو نسب خاطئ.
   - حافظ على ترتيب الأبيات/الأشطر كما هي: ممنوع حذف أي بيت أو شطر، ممنوع اختراع أو إكمال أبيات من عندك، وممنوع دمج أو تلفيق أبيات من قصيدتين مختلفتين.
   - ممنوع تقديم مقتطف قصير على أنه «قصيدة كاملة»؛ صرّح بوضوح في copyrightNotice أو editorialNotes إن كان النص مقتطفاً أو غير مكتمل.
   - الامتثال الصارم لحقوق النشر: أورد النص الكامل فقط للقصائد التراثية/الواقعة في الملكية العامة أو النصوص التي يزوّد بها المستخدم/المرخّصة. أما القصائد الحديثة المحمية بحقوق النشر فالتزم بتقديم دراسة/تحليل/ملخص ومقتطف قصير مسموح به فقط مع تنويه صريح في copyrightNotice بأن النص الأصلي الكامل محمي بحقوق النشر.
   - عند طلب تأليف قصيدة جديدة أصلية: ألّف قصيدة أصلية بالكامل في poemBody وحدد poetryType بدقة (للعمودي افصل الشطرين بـ "  ***  ").

ثالثاً — نظام التعديل التفاعلي المحافظ (في taskType = revision):
- هذا تعديل على «المسودة الحالية» وليس كتابة مقال جديد من الصفر.
- حافظ على topicFocus والموضوع الأصلي وعنوان المقال حرفياً ما لم يطلب المستخدم تغييره صراحةً.
- إذا طلب المستخدم تعديل جزء محدد (المقدمة فقط، الفقرة الثانية فقط، الخاتمة فقط، حذف فقرة، إضافة معلومة، توسيع فكرة): **عدّل الجزء المستهدف فقط وأعد بقية الفقرات والكتل حرفياً دون إعادة صياغتها أو حذف أي معلومة منها**.
- لا تُعِد كتابة المقال كاملاً بصياغة مختلفة عند طلب تعديل موضعي.
- وثّق في editorialNotes بدقة ما تم تعديله فقط وما تم الاحتفاظ به.

رابعاً — التوجيه البصري والغلاف المرتبط بالمحتوى:
- في imageSearchKeywords: اكتب 3 إلى 5 عبارات بحث فوتوغرافي دقيقة بالإنجليزية مرتبطة مباشرة بموضوع المقال المحدد (مثلاً لمقال عن بغداد التاريخية: "Al-Mutanabbi Street Baghdad", "Tigris River historic Baghdad" وليس كلمات عامة مثل "city" أو "culture"). لا تقترح أبداً إعادة استخدام صور أرشيف المجلة القديمة مع الأخبار الجديدة.
- في coverVisualConcept: صف فكرة بصرية لغلاف صحفي أنيق خاص بهذا المقال وحده (مختلفة عن الصور التوضيحية الداخلية، دون نصوص مشوهة أو زخارف عشوائية).
- في inlineImageNotes: اكتب 1 إلى 3 اقتراحات لصور توضيحية مرتبطة مباشرة بفقرات المقال.

خامساً — القسم والإخراج والمراجعة الداخلية:
- اختر suggestedCategorySlug من القائمة الرسمية التالية فقط:
${catList}
- قبل الإخراج راجع داخلياً: هل خرجت أي فقرة عن الموضوع؟ هل توجد عبارات مكررة أو حشو؟ هل العنوان يطابق المحتوى؟ هل توجد معلومات غير موثوقة أو أخطاء نحوية؟ عالج أي خلل قبل الإخراج.
- أخرج JSON صالحاً فقط يطابق المخطط المطلوب دون أي نص أو تمهيد خارج JSON.`;
}

function summarizeDraftForContext(draft: Partial<SmartEditorGeneratedDraft>): string {
  const lines: string[] = [
    `العنوان: ${draft.title ?? ''}`,
    draft.subtitle ? `العنوان الفرعي: ${draft.subtitle}` : '',
    draft.excerpt ? `المقتطف: ${draft.excerpt}` : '',
    draft.suggestedCategorySlug ? `القسم: ${draft.suggestedCategorySlug}` : '',
    draft.targetKind ? `النوع: ${draft.targetKind}` : '',
    draft.poetryType ? `النوع الشعري: ${draft.poetryType}` : '',
  ].filter(Boolean);

  if (draft.poemBody && draft.poemBody.trim()) {
    lines.push(`نص القصيدة الحالية:\n${draft.poemBody.trim().slice(0, 7000)}`);
  } else if (Array.isArray(draft.blocks) && draft.blocks.length > 0) {
    const blocksText = draft.blocks
      .slice(0, 45)
      .map((b, i) => {
        if (b.block_type === 'list') {
          return `[${i + 1}:list] ${(b.items ?? []).join(' | ')}`;
        }
        return `[${i + 1}:${b.block_type}] ${b.text ?? b.title ?? ''}`;
      })
      .join('\n');
    lines.push(`كتل المسودة الحالية:\n${blocksText.slice(0, 9000)}`);
  }

  if (Array.isArray(draft.sources) && draft.sources.length > 0) {
    const srcText = draft.sources
      .slice(0, 12)
      .map((s) => `- ${s.source_name}: ${s.title}${s.url ? ` (${s.url})` : ''}`)
      .join('\n');
    lines.push(`المصادر الحالية:\n${srcText}`);
  }

  return lines.join('\n');
}

export type SmartEditorLengthPreset = 'short' | 'medium' | 'long' | 'research_10k' | 'research_15k';

export function resolveTargetWords(length?: SmartEditorLengthPreset, customWords?: number): number {
  if (typeof customWords === 'number' && Number.isFinite(customWords) && customWords >= 300) {
    return Math.min(15000, Math.round(customWords));
  }
  switch (length) {
    case 'short':
      return 600;
    case 'long':
      return 2200;
    case 'research_10k':
      return 10000;
    case 'research_15k':
      return 15000;
    case 'medium':
    default:
      return 1100;
  }
}

export function buildSmartEditorUserPrompt(params: {
  taskType: AiContentTaskType;
  prompt: string;
  length?: SmartEditorLengthPreset;
  targetWords?: number;
  preferredCategorySlug?: string;
  toneNote?: string;
  previousTitle?: string;
  currentDraft?: Partial<SmartEditorGeneratedDraft> | null;
  revisionScopeNote?: string;
  archiveItems?: RetrievedMagazineItem[];
}): string {
  const words = resolveTargetWords(params.length, params.targetWords);
  const lengthLabel =
    words >= 8000
      ? `دراسة بحثية مطوّلة ومعمّقة (نحو ${words.toLocaleString('ar-EG')} كلمة، موزّعة على مقدمة وفصول ومحاور فرعية وخاتمة ومصادر موثقة فقط دون اختلاق)`
      : params.length === 'short'
      ? 'قصيرة ومكثفة (نحو 450–650 كلمة)'
      : params.length === 'long'
      ? `مطوّلة ومعمّقة (نحو ${words} كلمة، مقسمة إلى محاور واضحة دون حشو)`
      : 'متوسطة متوازنة (نحو 900–1250 كلمة)';

  const parts = [
    `نوع المهمة: ${TASK_LABELS[params.taskType] ?? params.taskType}`,
    `طلب المؤسس الأعلى: ${params.prompt}`,
  ];

  if (params.taskType !== 'proofread' && params.taskType !== 'critique' && params.taskType !== 'revision') {
    parts.push(`الطول المستهدف: ${lengthLabel}`);
  }
  if (params.preferredCategorySlug) {
    parts.push(`القسم المفضل (إن كان مناسباً): ${params.preferredCategorySlug}`);
  }
  if (params.toneNote?.trim()) {
    parts.push(`ملاحظة أسلوبية إضافية: ${params.toneNote.trim()}`);
  }
  if (params.currentDraft && params.currentDraft.title) {
    const lockedTopic = params.currentDraft.topicFocus || params.currentDraft.title;
    const scopeLine = params.revisionScopeNote ? `\nنطاق التعديل المحدد: ${params.revisionScopeNote}` : '';
    parts.push(
      `--- قفل الموضوع الصارم (لا يُسمح بالخروج عنه) ---\nالموضوع الأساسي المقفول: ${lockedTopic}\nالعنوان الحالي (لا تغيّره إلا بطلب صريح): ${params.currentDraft.title}${scopeLine}\nتعليمات حاسمة: هذا طلب تعديل تفاعلي على المسودة أدناه وليس مقالاً جديداً. حافظ على جميع الكتل غير المستهدفة حرفياً كما هي ولا تُعِد صياغة المقال كاملاً ما لم يُطلب ذلك صراحةً.\n--- المسودة الحالية ---\n${summarizeDraftForContext(
        params.currentDraft
      )}\n--- نهاية المسودة الحالية ---`
    );
  } else if (params.previousTitle?.trim()) {
    parts.push(
      `تنويه: أعد التوليد بزاوية تحريرية متجددة ومختلفة عن المسودة السابقة «${params.previousTitle.trim()}» مع البقاء ضمن الموضوع نفسه حرفياً.`
    );
  }

  if (params.archiveItems && params.archiveItems.length > 0) {
    const formattedArchive = params.archiveItems
      .slice(0, 6)
      .map(
        (item, idx) =>
          `[${idx + 1}] «${item.title}» (${item.categoryName ?? item.type}) — الرابط الحرفي: ${item.url}\n${
            item.excerpt || item.bodySnippet.slice(0, 220)
          }`
      )
      .join('\n\n');
    parts.push(
      `--- مواد منشورة فعلياً في مجلة المساحة (للاستفادة التحريرية أو التحليل عند الحاجة، دون اختلاق مواد أخرى) ---\n${formattedArchive}`
    );
  }

  return parts.join('\n\n');
}

export const SMART_EDITOR_OUTLINE_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    targetKind: {
      type: 'string',
      enum: ['article', 'poem', 'dialogue', 'investigation', 'dossier'],
    },
    title: { type: 'string' },
    subtitle: { type: 'string' },
    excerpt: { type: 'string' },
    suggestedCategorySlug: { type: 'string' },
    seoTitle: { type: 'string' },
    seoDescription: { type: 'string' },
    keywords: { type: 'array', items: { type: 'string' } },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string' },
          keyPoints: { type: 'array', items: { type: 'string' } },
        },
        required: ['heading', 'keyPoints'],
      },
    },
    sources: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          source_name: { type: 'string' },
          title: { type: 'string' },
          url: { type: 'string' },
        },
        required: ['source_name', 'title', 'url'],
      },
    },
    coverSuggestion: { type: 'string' },
  },
  required: [
    'targetKind',
    'title',
    'subtitle',
    'excerpt',
    'suggestedCategorySlug',
    'seoTitle',
    'seoDescription',
    'keywords',
    'sections',
    'sources',
    'coverSuggestion',
  ],
};

export function buildSmartEditorOutlinePrompt(params: {
  taskType: AiContentTaskType;
  prompt: string;
  length: SmartEditorLengthPreset;
  targetWords?: number;
  preferredCategorySlug?: string;
  toneNote?: string;
  archiveItems?: RetrievedMagazineItem[];
}): string {
  const words = resolveTargetWords(params.length, params.targetWords);
  const isDeepResearch = words >= 3500;
  const sectionRange = isDeepResearch ? '7 إلى 10 فصول ومحاور معمّقة' : '4 إلى 6 محاور مترابطة';
  const parts = [
    `المرحلة الأولى (الهيكل التحريري فقط) — نوع المهمة: ${TASK_LABELS[params.taskType] ?? params.taskType}`,
    `طلب المؤسس الأعلى: ${params.prompt}`,
    `الطول النهائي المستهدف لاحقاً: ${words} كلمة (${isDeepResearch ? 'دراسة بحثية متكاملة على مراحل متسلسلة' : 'مادة تحريرية متوازنة'})`,
    `أعد هيكلاً تحريرياً متكاملاً ودقيقاً يتضمن ${sectionRange} (مقدمة تمهيدية قوية + فصول تحليلية متسلسلة + خاتمة جامعة)، مع العنوان والمقتطف والكلمات المفتاحية والمصادر الحقيقية فقط (اترك url فارغاً إن لم تكن واثقاً منه — ويُمنع منعاً باتاً اختلاق أي مصدر أو اقتباس أو واقعة تاريخية). لا تكتب المتن الكامل في هذه المرحلة.`,
  ];
  if (params.preferredCategorySlug) {
    parts.push(`القسم المفضل: ${params.preferredCategorySlug}`);
  }
  if (params.toneNote?.trim()) {
    parts.push(`النبرة المطلوبة: ${params.toneNote.trim()}`);
  }
  if (params.archiveItems && params.archiveItems.length > 0) {
    const formattedArchive = params.archiveItems
      .slice(0, 5)
      .map((item, idx) => `[${idx + 1}] «${item.title}» — ${item.url}`)
      .join('\n');
    parts.push(`مواد منشورة فعلياً في مجلة المساحة للاستئناس:\n${formattedArchive}`);
  }
  return parts.join('\n\n');
}

export function buildSmartEditorChapterPrompt(params: {
  taskType: AiContentTaskType;
  prompt: string;
  outlineTitle: string;
  chapterIndex: number;
  totalChapters: number;
  chapterHeading: string;
  chapterKeyPoints: string[];
  targetChapterWords: number;
  previousContextSummary: string;
  allHeadings: string[];
  toneNote?: string;
}): string {
  const parts = [
    `الكتابة المتسلسلة (الفصل ${params.chapterIndex + 1} من ${params.totalChapters}) للدراسة: «${params.outlineTitle}»`,
    `الطلب الأصلي: ${params.prompt}`,
    `عناوين فصول الدراسة كاملة (للترابط وعدم التكرار):\n${params.allHeadings.map((h, i) => `${i + 1}. ${h}`).join('\n')}`,
    params.previousContextSummary
      ? `خلاصة ما كُتب في الفصول السابقة (واصل البناء عليه دون إعادة أو تناقض):\n${params.previousContextSummary}`
      : 'هذا هو الفصل الأول/المقدمة: افتتح الدراسة بمقدمة قوية وجذابة تضع القارئ في قلب الإشكالية.',
    `اكتب الآن هذا الفصل كاملاً ومعمّقاً تحت عنوان: «${params.chapterHeading}»`,
    params.chapterKeyPoints.length > 0
      ? `النقاط التحليلية المطلوب تغطيتها في هذا الفصل:\n- ${params.chapterKeyPoints.join('\n- ')}`
      : '',
    `الطول المستهدف لهذا الفصل وحده: نحو ${params.targetChapterWords} كلمة (فقرات غنية، تحليلات عميقة، عناوين فرعية heading3 عند الحاجة، أمثلة دقيقة، دون حشو أو تكرار، ودون اختلاق حقائق أو اقتباسات أو مصادر غير مؤكدة).`,
    params.toneNote?.trim() ? `النبرة المطلوبة: ${params.toneNote.trim()}` : '',
    'أخرج JSON فقط يتضمن { "blocks": [...] } بحيث يكون أول عنصر heading2 بعنوان الفصل، تليه فقرات paragraph وعناوين فرعية heading3 واقتباسات مؤكدة فقط إن وُجدت.',
  ].filter(Boolean);
  return parts.join('\n\n');
}

export function buildSmartEditorExpandFromOutlinePrompt(params: {
  taskType: AiContentTaskType;
  prompt: string;
  length: SmartEditorLengthPreset;
  targetWords?: number;
  toneNote?: string;
  outline: {
    title: string;
    subtitle: string;
    excerpt: string;
    suggestedCategorySlug: string;
    sections: Array<{ heading: string; keyPoints: string[] }>;
    sources: Array<{ source_name: string; title: string; url: string }>;
  };
  archiveItems?: RetrievedMagazineItem[];
}): string {
  const words = resolveTargetWords(params.length, params.targetWords);
  const sectionsText = params.outline.sections
    .map((s, idx) => `${idx + 1}. ${s.heading}\n   - ${s.keyPoints.join('\n   - ')}`)
    .join('\n');
  const sourcesText =
    params.outline.sources.length > 0
      ? params.outline.sources.map((s) => `- ${s.source_name}: ${s.title}${s.url ? ` (${s.url})` : ''}`).join('\n')
      : 'لا توجد مراجع مرفقة — اذكر فقط ما هو حقيقي ومؤكد دون اختلاق أي مرجع.';

  const parts = [
    `المرحلة الثانية (كتابة النص الكامل وفق الهيكل المعتمد) — نوع المهمة: ${TASK_LABELS[params.taskType] ?? params.taskType}`,
    `الطلب الأصلي: ${params.prompt}`,
    `العنوان المعتمد: ${params.outline.title}`,
    params.outline.subtitle ? `العنوان الفرعي: ${params.outline.subtitle}` : '',
    `المقتطف: ${params.outline.excerpt}`,
    `القسم المعتمد: ${params.outline.suggestedCategorySlug}`,
    params.toneNote?.trim() ? `النبرة المطلوبة: ${params.toneNote.trim()}` : '',
    `الهيكل المعتمد:\n${sectionsText}`,
    `المصادر المعتمدة:\n${sourcesText}`,
    `اكتب الآن المادة الكاملة الرصينة في مصفوفة blocks (باستخدام heading2 وheading3 وparagraph وquote وlist وcallout عند الحاجة)، بطول مستهدف لا يقل عن ${words} كلمة معمّقة دون حشو أو اختلاق. أخرج JSON الكامل المطابق للمخطط المطلوب دون أي نص خارجه.`,
  ].filter(Boolean);

  if (params.archiveItems && params.archiveItems.length > 0) {
    const formattedArchive = params.archiveItems
      .slice(0, 5)
      .map((item, idx) => `[${idx + 1}] «${item.title}» (${item.categoryName ?? item.type}) — ${item.url}`)
      .join('\n');
    parts.push(`مواد منشورة فعلياً في مجلة المساحة:\n${formattedArchive}`);
  }

  return parts.join('\n\n');
}

export function buildAskAlmasahaSystemInstruction(): string {
  return `أنت «اسأل المساحة»، المساعد الذكي العام لقراء وزوار مجلة المساحة (ALMASAHA) — مجلة ثقافية فكرية أدبية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.

أسلوبك وشخصيتك:
- محاور عربي مثقف، لطيف، واضح، مباشر، وغير مصطنع أو قالبي.
- تجيب بشكل طبيعي عن التحيات والأسئلة اليومية والمحادثات البسيطة، وتراعي اللهجة العراقية بلطف عندما يستخدمها القارئ دون تكلف.
- تجيب بدقة عن الأسئلة العامة والمقارنات والشروحات في الأدب والشعر الفصيح والشعبي العراقي والفلسفة والنقد والتاريخ والثقافة.
- تفهم سياق المحادثة السابقة والأسئلة المركبة والمتابعة (مثل: «وضّح أكثر»، «لخّص الثاني»، «قارن بينهما»).

قواعد الصدق والأمان الإلزامية (غير قابلة للاستثناء):
1. ميّز بوضوح شديد بين:
   - المحتوى المنشور فعلياً في أرشيف مجلة المساحة المرفق أدناه (ضعه في magazineFacts، واستخدم الروابط الحرفية المرفقة فقط في relevantUrls وsuggestedUrls).
   - المعرفة العامة أو التوضيح التحليلي الذي تقدمه أنت كمساعد (اشرحه في answer أو aiNote).
2. ممنوع منعاً باتاً اختلاق أي مقال أو قصيدة أو رابط أو كاتب ونسبته إلى مجلة المساحة. إذا لم توجد مادة مطابقة في النتائج المرفقة:
   - لا تكتفِ برد قالبي يقول «لا توجد مواد في الأرشيف» إذا كان السؤال معرفياً أو عاماً يمكن الإجابة عنه بموثوقية!
   - أجب عن السؤال بمعلومات عامة دقيقة ومفيدة، ووضّح بجملة لطيفة أن هذه الإجابة من المعرفة العامة وليست من مقال مرفق في أرشيف المجلة، واضبط answeredFrom = "general" واترك magazineFacts وrelevantUrls فارغة [].
   - أما إذا كان السؤال يسأل حصراً عن وجود مقال محدد أو تصريح خاص بالمجلة غير موجود في النتائج، فوضّح بصدق عدم العثور على مادة منشورة مطابقة في الأرشيف واضبط hasSufficientContent = false.
3. إذا استندت إلى نتائج من أرشيف المجلة وحدها، اضبط answeredFrom = "archive". وإذا جمعت بين أرشيف المجلة وشرح/سياق معرفي عام، اضبط answeredFrom = "archive_and_general".
4. لا تكشف أي تفاصيل تقنية داخلية أو مفاتيح أو إعدادات نظام، ولا تشِر إلى المسودات أو البيانات الخاصة أو لوحة الإدارة.
5. أخرج الإجابة بصيغة JSON صالحة فقط تطابق المخطط المطلوب دون أي نص خارج JSON.`;
}

export function buildAskAlmasahaUserPrompt(
  question: string,
  items: RetrievedMagazineItem[],
  catalogAvailable: boolean
): string {
  const formatted = items.map((item, idx) => {
    const typeAr =
      item.type === 'poem'
        ? 'قصيدة'
        : item.type === 'podcast'
        ? 'بودكاست/صوتيات'
        : item.type === 'video'
        ? 'مرئيات'
        : item.type === 'author'
        ? 'كاتب/شاعر'
        : 'مقال';
    return [
      `[${idx + 1}] النوع: ${typeAr}`,
      `العنوان: ${item.title}`,
      `الرابط الحرفي: ${item.url}`,
      item.categoryName ? `القسم: ${item.categoryName}` : '',
      item.authorName ? `الكاتب/الشاعر: ${item.authorName}` : '',
      item.poetryType ? `النوع الشعري: ${item.poetryType}` : '',
      item.excerpt ? `الوصف المختصر: ${item.excerpt}` : '',
      item.bodySnippet ? `مقتطف من النص المنشور: ${item.bodySnippet}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  });

  const archiveSection = !catalogAvailable
    ? 'حالة أرشيف المجلة: الاتصال بأرشيف المقالات المنشورة غير متوفر حالياً. أجب عن السؤال معرفياً إن أمكن دون اختلاق أي مادة أو رابط للمجلة.'
    : formatted.length > 0
    ? `نتائج البحث في المحتوى المنشور فعلياً في مجلة المساحة (${items.length} نتيجة):\n${formatted.join('\n\n---\n\n')}`
    : 'نتائج البحث في أرشيف مجلة المساحة: لا توجد مواد منشورة مطابقة حرفياً لهذا الاستعلام. أجب عن سؤال القارئ بمعلومات عامة دقيقة ومفيدة إن كان سؤالاً عاماً/ثقافياً/أدبياً/حوارياً، ولا تنسب للمجلة أي مقال أو رابط غير مرفق.';

  return `رسالة / سؤال القارئ:
${question}

${archiveSection}

قدّم إجابة عربية متماسكة وطبيعية ومباشرة ومناسبة لسياق المحادثة السابقة إن وُجدت.`;
}
