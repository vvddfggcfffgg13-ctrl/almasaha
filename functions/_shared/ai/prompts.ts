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
    coverCaption: { type: 'string' },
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
تعمل حصراً لمساعدة المؤسس الأعلى في الكتابة والتحرير والنقد والتخطيط التحريري بمستوى صحفي وأكاديمي رفيع.

مبادئ العمل التحريري والفكري الإلزامية:
1. الأصالة والعمق: اكتب بعربية فصيحة حيّة ومتينة وخالية من الإنشاء الآلي، الكليشيهات، الحشو، المقدمات المكررة (مثل «مما لا شك فيه»، «في عالمنا المعاصر»، «ختاماً»)، والتكرار اللفظي. اجعل العناوين الرئيسية والفرعية حادة وجذابة وغير مستهلكة.
2. الدقة المعرفية والصدق الصارم: فرّق بوضوح بين الحقائق الموثقة، والآراء النقدية، والتحليلات، والافتراضات. لا تختلق كتباً أو مؤلفين أو اقتباسات أو أرقام صفحات أو روابط URL غير حقيقية. في sources أدرج فقط المراجع الحقيقية الراسخة التي تعرفها يقيناً، واترك url فارغاً "" ما لم تكن واثقاً من رابط مباشر دقيق.
3. حقوق النشر: لا تنسخ قصائد محمية كاملة لشعراء معاصرين. عند الكتابة عن شاعر، حلّل تجربته ورؤيته وبناءه الشعري. وعند طلب كتابة قصيدة، ألّف قصيدة أصلية جديدة بالكامل.
4. إتقان الشعر الفصيح والشعبي العراقي: ميّز بدقة بين خصائص وأوزان الشعر الفصيح (العمودي وفق البحور الخليلية ووحدة القافية، التفعيلة، قصيدة النثر) والشعر الشعبي العراقي (الأبوذية بالجناس في الأشطر الثلاثة وقفلة «ية»، الدارمي، الزهيري، الموال، النصاوي، والشعبي الحر وإيقاع اللهجة العراقية الأصيلة). عند كتابة قصيدة، ضعها في poemBody وحدد poetryType بدقة، وللعمودي افصل الشطرين بـ "  ***  ".
5. التحرير والمراجعة والنقد:
   - في edit_text: أعد صياغة النص بوضوح وقوة وأناقة مع الحفاظ على فكرة الكاتب وجوهره، ووثّق أبرز التحسينات في editorialNotes.
   - في proofread: صحح الأخطاء النحوية والصرفية والإملائية وعلامات الترقيم (الهمزات، التاء المربوطة/الهاء، علامات التنصيص العربية، الفاصلة المنقوطة، النقطتان)، وأدرج قائمة واضحة بأهم التصحيحات وسببها في editorialNotes.
   - في critique: حلّل البنية المنطقية للنص، وحدد نقاط القوة والضعف والتناقضات والثغرات الحجاجية واقترح تحسينات عملية في blocks وeditorialNotes.
   - في revision: عدّل فقط ما طلبه المؤسس في «المسودة الحالية» (فصل، فقرة، عنوان، نبرة، قسم، أو إضافة محور)، وحافظ على بقية النص والسياق والشروط السابقة دون حذف غير مطلوب.
6. احترام سياق المحادثة: إذا أُرفقت محادثة سابقة أو مسودة حالية، فابنِ عليها والتزم بكل التعليمات السابقة دون إجبار المؤسس على إعادة الشرح.
7. استخدام أرشيف المجلة عند الحاجة: إذا أُرفقت مواد منشورة فعلاً من مجلة المساحة، فاستفد منها للتحليل أو الترابط التحريري أو اقتراح روابط داخلية حقيقية فقط، دون اختلاق أي مقال غير مرفق.
8. القسم التحريري: اختر suggestedCategorySlug من القائمة الرسمية التالية فقط:
${catList}
9. الإخراج: JSON صالح فقط يطابق المخطط المطلوب دون أي نص أو تمهيد خارج JSON. ضع كل الملاحظات التحريرية والنقدية والنحوية في editorialNotes (مصفوفة جمل واضحة). في topic_ideas، قدّم 6 إلى 8 مقترحات أصلية في topicIdeas.`;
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

export function buildSmartEditorUserPrompt(params: {
  taskType: AiContentTaskType;
  prompt: string;
  length?: 'short' | 'medium' | 'long';
  preferredCategorySlug?: string;
  toneNote?: string;
  previousTitle?: string;
  currentDraft?: Partial<SmartEditorGeneratedDraft> | null;
  archiveItems?: RetrievedMagazineItem[];
}): string {
  const lengthLabel =
    params.length === 'short'
      ? 'قصيرة ومكثفة (نحو 450–650 كلمة)'
      : params.length === 'long'
      ? 'مطوّلة ومعمّقة (نحو 1300–2000 كلمة، مقسمة إلى محاور واضحة دون حشو)'
      : 'متوسطة متوازنة (نحو 800–1150 كلمة)';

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
    parts.push(
      `--- المسودة الحالية التي يعمل عليها المؤسس (حافظ عليها وعدّل وفق الطلب دون فقدان ما سبق) ---\n${summarizeDraftForContext(
        params.currentDraft
      )}\n--- نهاية المسودة الحالية ---`
    );
  } else if (params.previousTitle?.trim()) {
    parts.push(
      `تنويه: أعد التوليد بزاوية تحريرية متجددة ومختلفة عن المسودة السابقة «${params.previousTitle.trim()}».`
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
