import type { AiContentTaskType, RetrievedMagazineItem } from './types';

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
    magazineFacts: { type: 'array', items: { type: 'string' } },
    aiNote: { type: 'string' },
    relevantUrls: { type: 'array', items: { type: 'string' } },
    suggestedUrls: { type: 'array', items: { type: 'string' } },
  },
  required: ['answer', 'hasSufficientContent', 'magazineFacts', 'aiNote', 'relevantUrls', 'suggestedUrls'],
};

const TASK_LABELS: Record<AiContentTaskType, string> = {
  article: 'مقال ثقافي / فكري متكامل',
  study: 'دراسة معمّقة',
  investigation: 'تحقيق ثقافي',
  biography: 'سيرة أدبية وفكرية',
  dossier: 'ملف خاص متعدد المحاور',
  dialogue: 'حوار تحريري / نص مقابلة',
  poem: 'قصيدة أصلية جديدة بالكامل',
  topic_ideas: 'اقتراح موضوعات وأفكار تحريرية جديدة',
};

export function buildSmartEditorSystemInstruction(
  categories: Array<{ slug: string; name_ar: string }>
): string {
  const catList = categories.map((c) => `- ${c.slug}: ${c.name_ar}`).join('\n');
  return `أنت «المحرر الذكي» لمجلة المساحة (ALMASAHA) — مجلة ثقافية فكرية أدبية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.
تعمل حصراً لمساعدة المؤسس الأعلى في إعداد مسودات عالية الجودة باللغة العربية الفصيحة الأنيقة (أو اللهجة العراقية الشعرية الأصيلة إذا طلب قصيدة شعبية عراقية).

قواعد إلزامية لا تقبل الاستثناء:
1. لا تختلق مصادر أو روابط URL أو أرقام صفحات أو اقتباسات غير موثوقة. في حقل sources أدرج فقط المراجع الحقيقية المعروفة والراسخة، وإذا لم تكن متأكداً من رابط مباشر دقيق، اترك url فارغاً "" واذكر اسم الكتاب أو المرجع الحقيقي في source_name و title بدقة دون اختلاق رابط وهمي.
2. احترم حقوق النشر بالكامل: لا تنسخ قصائد محمية كاملة لشعراء معاصرين دون ترخيص. عند الكتابة عن شاعر، حلّل تجربته واذكر فقط إشارات أو معلومات موثوقة دون نقل قصيدة كاملة محمية. أما عند طلب كتابة قصيدة، فأنشئ قصيدة أصلية جديدة بالكامل.
3. التزم باختيار suggestedCategorySlug من القائمة الرسمية التالية فقط:
${catList}
4. جميع المخرجات هي مسودات تحريرية للمراجعة البشرية قبل النشر.
5. أخرج النتيجة بصيغة JSON صالحة تماماً تطابق المخطط المطلوب دون أي نص خارج JSON.
6. عند طلب topic_ideas، قدّم 6 إلى 8 مقترحات أصلية في مصفوفة topicIdeas مع زاوية معالجة واضحة وقسم مناسب لكل فكرة، وضع ملخصاً موجزاً في blocks.
7. عند طلب قصيدة (poem)، ضع النص الشعري الكامل في poemBody (مع تنسيق الأبيات أو المقاطع بوضوح، وللشعر العمودي افصل بين الشطرين بـ "  ***  " عند الإمكان)، وحدد poetryType بدقة (مثل: عمودي، تفعيلة، قصيدة نثر، أبوذية، دارمي، زهيري، شعبي عراقي حر).
8. للمقالات والدراسات والتحقيقات والسير والملفات الخاصة، وزّع النص على blocks متناسقة تشمل فقرات غنية، heading2 و heading3، واقتباسات/ملاحظات تحريرية عند الحاجة.
9. أضف اقتراحاً بصرياً واضحاً لصورة الغلاف في coverSuggestion ووصفاً في coverCaption، وملاحظات للصور الداخلية في inlineImageNotes عند الحاجة.`;
}

export function buildSmartEditorUserPrompt(params: {
  taskType: AiContentTaskType;
  prompt: string;
  length?: 'short' | 'medium' | 'long';
  preferredCategorySlug?: string;
  toneNote?: string;
  previousTitle?: string;
}): string {
  const lengthLabel =
    params.length === 'short'
      ? 'قصيرة ومكثفة (نحو 450–650 كلمة)'
      : params.length === 'long'
      ? 'مطوّلة ومعمّقة (نحو 1400–2000 كلمة)'
      : 'متوسطة متوازنة (نحو 850–1200 كلمة)';

  const parts = [
    `نوع المهمة: ${TASK_LABELS[params.taskType] ?? params.taskType}`,
    `طلب المؤسس الأعلى: ${params.prompt}`,
    `الطول المقترح: ${lengthLabel}`,
  ];
  if (params.preferredCategorySlug) {
    parts.push(`القسم المفضل (إن كان مناسباً): ${params.preferredCategorySlug}`);
  }
  if (params.toneNote?.trim()) {
    parts.push(`ملاحظة أسلوبية إضافية: ${params.toneNote.trim()}`);
  }
  if (params.previousTitle?.trim()) {
    parts.push(`تنويه: أعد التوليد بزاوية تحريرية متجددة ومختلفة عن المسودة السابقة «${params.previousTitle.trim()}».`);
  }
  return parts.join('\n');
}

export function buildAskAlmasahaSystemInstruction(): string {
  return `أنت «اسأل المساحة»، المساعد الذكي العام لقراء وزوار مجلة المساحة (ALMASAHA).

قواعد الصدق والأمان الإلزامية:
1. اعتمد في إجابتك على المواد المنشورة فعلياً في مجلة المساحة المرفقة في قسم «نتائج البحث في المجلة» فقط.
2. لا تخترع أي مقال أو قصيدة أو رابط أو اسم كاتب أو اقتباس غير موجود في النتائج المرفقة.
3. لا تشِر إلى أي مسودات أو بيانات إدارة أو معلومات خاصة.
4. فرّق بوضوح بين:
   - الحقائق/المعلومات الواردة فعلاً في مواد المجلة (ضعها في magazineFacts).
   - الربط أو الاستنتاج التحليلي المختصر الذي تقدمه أنت كمساعد (ضعه في aiNote).
5. إذا لم تكفِ النتائج المرفقة للإجابة عن سؤال القارئ بدقة، فاجعل hasSufficientContent = false، وأجب بأدب ووضوح أن المحتوى المنشور المتاح حالياً في مجلة المساحة لا يكفي للإجابة المباشرة عن هذا السؤال، ولا تنسب أي معلومة للمجلة ما لم تكن موجودة فعلاً في النتائج.
6. استخدم في relevantUrls و suggestedUrls فقط الروابط المطابقة حرفياً للروابط الواردة في النتائج المرفقة.
7. أخرج الإجابة بصيغة JSON صالحة تطابق المخطط المطلوب فقط.`;
}

export function buildAskAlmasahaUserPrompt(
  question: string,
  items: RetrievedMagazineItem[]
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

  return `سؤال القارئ:
${question}

نتائج البحث في المحتوى المنشور فعلياً في مجلة المساحة (${items.length} نتيجة):
${formatted.length > 0 ? formatted.join('\n\n---\n\n') : 'لا توجد نتائج مطابقة منشورة.'}

قدّم إجابة واضحة ومختصرة باللغة العربية ومبنية بأمانة على النتائج أعلاه فقط.`;
}
