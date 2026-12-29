/**
 * Intent classification for «اسأل المساحة» so greetings, thanks, farewells,
 * small talk, help questions, and restricted admin/draft requests are handled
 * naturally without forcing an article-archive lookup.
 */

export type ReaderMessageIntent =
  | { kind: 'greeting'; reply: string }
  | { kind: 'thanks'; reply: string }
  | { kind: 'farewell'; reply: string }
  | { kind: 'help'; reply: string }
  | { kind: 'smalltalk'; reply: string }
  | { kind: 'restricted'; reply: string }
  | { kind: 'knowledge' };

function normalizeForIntent(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/گ/g, 'ك')
    .replace(/چ/g, 'ج')
    .replace(/پ/g, 'ب')
    // Collapse 3+ repeated letters (e.g. هلااا -> هلا, مرحبااا -> مرحبا)
    .replace(/([\p{L}])\1{2,}/gu, '$1')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const GREETING_PHRASES = [
  'السلام عليكم ورحمه الله وبركاته',
  'السلام عليكم ورحمه الله',
  'السلام عليكم',
  'سلام عليكم',
  'عليكم السلام',
  'وعليكم السلام',
  'صباح الخير',
  'صباح النور',
  'صباح الورد',
  'مساء الخير',
  'مساء النور',
  'مساء الورد',
  'يا هلا',
  'اهلا وسهلا',
  'اهلا بك',
  'اهلا بيك',
  'هلا بيك',
  'هلا والله',
  'هلا وغلا',
  'مرحبا بك',
  'شلونك شخبارك',
  'كيف حالك',
  'كيف اخبارك',
  'شلونك',
  'شخبارك',
  'شلونكم',
  'كيفك',
  'كيفكم',
  'good morning',
  'good evening',
  'good afternoon',
  'how are you',
  'هلا',
  'هلو',
  'اهلا',
  'اهلين',
  'مرحبا',
  'مرحبتين',
  'سلام',
  'تحيه',
  'تحياتي',
  'هاي',
  'hello',
  'hi',
  'hey',
];

const THANKS_PHRASES = [
  'شكرا جزيلا',
  'شكرا لك',
  'الف شكر',
  'يعطيك العافيه',
  'الله يعطيك العافيه',
  'جزاك الله خير',
  'جزاك الله خيرا',
  'بارك الله فيك',
  'عاشت ايدك',
  'تسلم ايدك',
  'رحم الله والديك',
  'thank you',
  'thanks a lot',
  'شكرا',
  'مشكور',
  'مشكوره',
  'تسلم',
  'تسلمين',
  'يسلمو',
  'يسلموا',
  'thanks',
  'thx',
];

const FAREWELL_PHRASES = [
  'مع السلامه',
  'في امان الله',
  'الي اللقاء',
  'تصبح علي خير',
  'دمت بخير',
  'بامان الله',
  'اشوفك بخير',
  'وداعا',
  'باي',
  'goodbye',
  'good bye',
  'see you',
  'bye',
];

const HELP_PHRASES = [
  'من انت',
  'شنو انت',
  'ما انت',
  'شنو تكدر تسوي',
  'ماذا تفعل',
  'ماذا تستطيع ان تفعل',
  'كيف اسالك',
  'كيف استخدمك',
  'شلون استخدمك',
  'كيف تساعدني',
  'شنو وظيفتك',
  'ما وظيفتك',
  'عرف بنفسك',
  'عرفني بنفسك',
  'ساعدني',
  'مساعده',
  'who are you',
  'what can you do',
  'help',
];

const SMALLTALK_PHRASES = [
  'الحمد لله',
  'بخير الحمد لله',
  'تمام التمام',
  'كلشي تمام',
  'زين الحمد لله',
  'تمام',
  'بخير',
  'زين',
  'ممتاز',
  'حلو',
  'جميل',
  'رائع',
  'اوكي',
  'اوك',
  'ماشي',
  'طيب',
  'حسنا',
  'ok',
  'okay',
  'cool',
  'nice',
  'great',
];

const RESTRICTED_PATTERNS: RegExp[] = [
  /(?:المسودات|مسوده|مسودات غير منشوره|مقالات غير منشوره|قصائد غير منشوره)/,
  /(?:لوحه الاداره|بيانات الاداره|صلاحيات الاداره|حساب المؤسس)/,
  /(?:مفتاح api|مفاتيح api|api key|كلمه مرور|كلمات المرور|باسورد|password|secret|توكن|token)/,
  /(?:بيانات المستخدمين|ايميلات الاعضاء|ايميلات المستخدمين|بريد المستخدمين|معلومات خاصه)/,
];

function stripMatchedPrefix(normalized: string, phrases: string[]): string {
  for (const phrase of phrases) {
    if (normalized === phrase) return '';
    if (normalized.startsWith(`${phrase} `)) {
      return normalized.slice(phrase.length).trim();
    }
  }
  return normalized;
}

function matchesOnlySocialTokens(normalized: string, allSocial: Set<string>): boolean {
  if (!normalized) return true;
  const tokens = normalized.split(' ').filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => allSocial.has(t));
}

const SOCIAL_FILLER_TOKENS = new Set([
  'يا', 'والله', 'بك', 'بيك', 'لك', 'لكم', 'اخي', 'صديقي', 'عزيزي', 'استاذ', 'استاذي',
  'هلا', 'هلو', 'اهلا', 'اهلين', 'مرحبا', 'سلام', 'عليكم', 'صباح', 'مساء', 'الخير',
  'النور', 'الورد', 'شلونك', 'شخبارك', 'كيف', 'حالك', 'كيفك', 'تمام', 'زين', 'بخير',
  'الحمد', 'لله', 'شكرا', 'مشكور', 'تسلم', 'يسلمو', 'مع', 'السلامه', 'باي', 'الله',
  'جزيلا', 'يعطيك', 'العافيه', 'طيب', 'حلو', 'ممتاز', 'hi', 'hello', 'hey', 'thanks',
]);

function pickGreetingReply(norm: string): string {
  if (norm.includes('السلام عليكم') || norm.includes('سلام عليكم')) {
    return 'وعليكم السلام ورحمة الله وبركاته! أهلاً بك في مجلة المساحة. يمكنك سؤالي عن المقالات والقصائد والكتّاب والموضوعات المنشورة في المجلة، وسأساعدك في الوصول إلى ما تبحث عنه.';
  }
  if (norm.includes('صباح')) {
    return 'صباح الخير والنور! أهلاً بك في مجلة المساحة. يسعدني مساعدتك في استكشاف المقالات والقصائد والموضوعات المنشورة في المجلة.';
  }
  if (norm.includes('مساء')) {
    return 'مساء الخير والنور! أهلاً بك في مجلة المساحة. يمكنك سؤالي عن أي موضوع ثقافي أو أدبي أو قصيدة منشورة في المجلة.';
  }
  if (norm.includes('شلونك') || norm.includes('شخبارك') || norm.includes('كيف حالك') || norm.includes('كيفك') || norm.includes('how are you')) {
    return 'أهلاً بك! أنا بخير وجاهز لمساعدتك في مجلة المساحة. كيف يمكنني مساعدتك اليوم؟ يمكنك سؤالي عن المقالات والقصائد والكتّاب والموضوعات المنشورة.';
  }
  return 'أهلاً بك في مجلة المساحة! يسعدنا وجودك. يمكنك سؤالي عن المقالات والقصائد والموضوعات المنشورة في المجلة، وسأساعدك في الوصول إلى ما تبحث عنه.';
}

export function classifyReaderMessage(rawMessage: string): ReaderMessageIntent {
  const norm = normalizeForIntent(rawMessage);
  if (!norm) {
    return {
      kind: 'help',
      reply:
        'أهلاً بك في مجلة المساحة! اكتب سؤالك عن مقال أو قصيدة أو شاعر أو موضوع ثقافي منشور في المجلة وسأبحث لك فيه.',
    };
  }

  // Strictly block explicit requests for drafts, admin internals, secrets, or private user data
  for (const re of RESTRICTED_PATTERNS) {
    if (re.test(norm)) {
      return {
        kind: 'restricted',
        reply:
          'عذراً، لا يملك مساعد «اسأل المساحة» أي وصول إلى المسودات غير المنشورة أو لوحة الإدارة أو بيانات المستخدمين أو مفاتيح النظام. أستطيع مساعدتك فقط في المحتوى المنشور للقرّاء داخل مجلة المساحة.',
      };
    }
  }

  // Exact or social-only thanks
  const afterThanks = stripMatchedPrefix(norm, THANKS_PHRASES);
  if (
    THANKS_PHRASES.includes(norm) ||
    (afterThanks !== norm && (!afterThanks || matchesOnlySocialTokens(afterThanks, SOCIAL_FILLER_TOKENS)))
  ) {
    return {
      kind: 'thanks',
      reply:
        'على الرحب والسعة! يسعدني دائماً مساعدتك. إذا كان لديك أي سؤال آخر عن مقالات أو قصائد أو موضوعات مجلة المساحة، أنا هنا.',
    };
  }

  // Exact or social-only farewell
  const afterFarewell = stripMatchedPrefix(norm, FAREWELL_PHRASES);
  if (
    FAREWELL_PHRASES.includes(norm) ||
    (afterFarewell !== norm && (!afterFarewell || matchesOnlySocialTokens(afterFarewell, SOCIAL_FILLER_TOKENS)))
  ) {
    return {
      kind: 'farewell',
      reply:
        'في أمان الله ومع السلامة! يسعدنا لقاؤك مجدداً في مجلة المساحة في أي وقت، ونتمنى لك قراءة ممتعة.',
    };
  }

  // Help / identity questions
  if (HELP_PHRASES.includes(norm)) {
    return {
      kind: 'help',
      reply:
        'أنا «اسأل المساحة»، مساعد القراء والزوار في مجلة المساحة. أستطيع الرد على تحياتك ومساعدتك في البحث داخل المقالات والقصائد والصوتيات والمرئيات والكتّاب المنشورين فعلياً في المجلة مع روابط مباشرة — دون الحاجة لتسجيل الدخول، ودون أي وصول إلى المسودات أو البيانات الخاصة.',
    };
  }

  // Pure greetings (including combined social greetings like "هلا شلونك" or "هلا والله")
  // If a real content question follows the greeting (e.g. "مرحباً أريد مقالات عن الفلسفة"),
  // route to 'knowledge' so the question is answered from the archive.
  const afterGreeting = stripMatchedPrefix(norm, GREETING_PHRASES);
  if (
    GREETING_PHRASES.includes(norm) ||
    (afterGreeting !== norm && (!afterGreeting || matchesOnlySocialTokens(afterGreeting, SOCIAL_FILLER_TOKENS))) ||
    matchesOnlySocialTokens(norm, SOCIAL_FILLER_TOKENS)
  ) {
    return {
      kind: 'greeting',
      reply: pickGreetingReply(norm),
    };
  }

  // Brief polite small talk
  if (SMALLTALK_PHRASES.includes(norm)) {
    return {
      kind: 'smalltalk',
      reply:
        'يسعدني ذلك! إن رغبت في استكشاف مقال أو قصيدة أو موضوع ثقافي منشور في مجلة المساحة، اكتب سؤالك وسأبحث لك مباشرة.',
    };
  }

  return { kind: 'knowledge' };
}
