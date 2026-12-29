/**
 * Intelligent Arabic & Multilingual Entity Resolver and Identity Verification Engine
 * for ALMASAHA Global Image Search Engine.
 *
 * Solves root-cause Arabic search failures by:
 *  1. Normalizing Arabic orthography (diacritics, tatweel, hamzas, ى/ي, ة/ه, عبد ال/عبدال, ابن/بن, ابو/أبو).
 *  2. Resolving entities via an extensible curated Iraqi/Arab/Global knowledge base
 *     combined with live keyless Wikidata + Wikipedia cross-language resolution (AR / EN / FR).
 *  3. Discovering exact Wikimedia Commons categories (P373) and canonical Wikipedia article titles.
 *  4. Verifying candidate image identity using title, description, metadata, original page URL,
 *     category, historical context, and negative disambiguation terms.
 *  5. Ranking by entity identity FIRST, then relevance, source reliability, description accuracy,
 *     image quality, historical context, and licensing clarity.
 */

import { readResponseJsonSafely } from '../../../src/lib/safeJson.ts';
import type {
  GlobalImageCandidate,
  GlobalImageProviderId,
  ResolvedEntityKind,
  ResolvedSearchEntity,
} from '../../../src/lib/mediaStudioTypes.ts';

const USER_AGENT = 'ALMASAHA-GlobalMediaEngine/3.1 (https://almasaha.pages.dev; editorial)';
const RESOLVER_TIMEOUT_MS = 5500;

export const ENTITY_KIND_LABELS_AR: Record<ResolvedEntityKind, string> = {
  person: 'شخصية',
  place: 'مكان / مدينة',
  monument: 'معلم / نصب تاريخي',
  event: 'حدث تاريخي',
  historical_topic: 'حقبة / موضوع تاريخي',
  work: 'عمل أدبي / فني',
  theme: 'موضوع عام',
};

const ARABIC_TITLE_PREFIXES = new Set([
  'الملك', 'الامير', 'امير', 'الرئيس', 'الزعيم', 'الباشا', 'الشاعر', 'الاديب',
  'الفنان', 'المفكر', 'الفيلسوف', 'الدكتور', 'دكتور', 'د', 'الاستاذ', 'استاذ',
  'الشيخ', 'السيد', 'الامام', 'الطبيب', 'العالم', 'المؤرخ', 'النحات', 'الرسام',
  'الموسيقار', 'المطرب', 'صورة', 'صور', 'ارشيفيه', 'تاريخيه', 'نادره', 'عن',
]);

const GENERIC_WEAK_TOKENS = new Set([
  // Arabic generic words
  'عراق', 'عراقي', 'عراقيه', 'عرب', 'عربي', 'عربيه', 'بغداد', 'تاريخ', 'تاريخي', 'تاريخيه',
  'قديم', 'قديمه', 'ثوره', 'حرب', 'ملك', 'رئيس', 'وزراء', 'وزير', 'شاعر', 'اديب', 'فنان',
  'فيلسوف', 'مفكر', 'عالم', 'طبيب', 'صوره', 'صور', 'نصب', 'تمثال', 'ساحه', 'شارع', 'نهر',
  'مدينه', 'دوله', 'جمهوريه', 'مملكه', 'القديمه', 'العراقيه', 'المعاصر', 'محمد', 'احمد',
  'علي', 'حسن', 'حسين', 'عبد', 'عبدالله', 'ابراهيم', 'خليل', 'محمود', 'يوسف', 'سعيد',
  'كريم', 'قاسم', 'مصطفي', 'نوري', 'فيصل', 'فؤاد', 'جمال', 'كمال', 'عمر', 'طارق', 'ناصر',
  'بدر', 'جواد', 'فائق', 'كاظم', 'ناظم', 'هادي', 'ابو', 'ابن', 'بن', 'آل', 'ال', 'ام',
  'في', 'من', 'علي', 'الي', 'عن', 'مع', 'بين', 'حول', 'الاول', 'الثاني', 'اول', 'ثاني',
  // English generic words
  'iraq', 'iraqi', 'arab', 'arabic', 'baghdad', 'history', 'historical', 'historic', 'old',
  'ancient', 'vintage', 'archive', 'photo', 'portrait', 'image', 'picture', 'revolution',
  'republic', 'kingdom', 'king', 'president', 'prime', 'minister', 'leader', 'politician',
  'poet', 'writer', 'author', 'artist', 'painter', 'sculptor', 'philosopher', 'scholar',
  'physician', 'scientist', 'statue', 'monument', 'square', 'street', 'city', 'river',
  'the', 'and', 'for', 'from', 'with', 'first', 'second', 'abd', 'abdul', 'abdel', 'al',
  'el', 'ibn', 'bin', 'abu', 'muhammad', 'mohammed', 'mohamed', 'ahmed', 'ali', 'hasan',
  'hassan', 'hussein', 'mahdi', 'karim', 'qasim', 'kassem', 'faisal', 'nuri', 'said',
  'iraqis', 'middle', 'east', 'islamic', 'persian', 'muslim',
]);

/**
 * Full Arabic & multilingual normalization:
 * strips diacritics, tatweel, unifies hamzas (أإآٱ->ا, ؤ->و, ئ->ي),
 * ة->ه, ى->ي, collapses عبد ال... -> عبدال..., normalizes ابن/بن & punctuation.
 */
export function normalizeArabicEntity(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // tashkeel + tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[-_'’`.,:;!?()[\]{}"«»/\\|]+/g, ' ')
    .replace(/(^|\s)عبد\s+ال/g, '$1عبدال')
    .replace(/\b(abdul|abdel|abd\s+al|abd\s+el|abdul\s+)\s*/g, 'abd al ')
    .replace(/\b(al|el)\s+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Light Arabic normalization preserving word boundaries for display & substring matching.
 */
export function normalizeSearchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[-_'’`.,:;!?()[\]{}"«»/\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isArabicScript(s: string): boolean {
  return /[\u0600-\u06FF]/.test(s);
}

function uniqueStrings(list: Array<string | undefined | null>, max = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = String(item || '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = normalizeArabicEntity(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

export interface CuratedEntityEntry {
  id: string;
  kind: ResolvedEntityKind;
  canonicalAr: string;
  canonicalEn: string;
  canonicalFr?: string;
  arabicAliases: string[];
  englishAliases: string[];
  otherAliases?: string[];
  period?: string;
  contextAr: string;
  disambiguationNoteAr?: string;
  keywords: string[];
  excludeTerms: string[];
  commonsCategories: string[];
  wikiArTitle?: string;
  wikiEnTitle?: string;
  wikiFrTitle?: string;
  wikidataId?: string;
  /** Each inner array is an OR group; at least one group must strongly match candidate metadata. */
  anchorTokenGroups: string[][];
  isHistorical: boolean;
  isIraqiOrArab: boolean;
  /** Match phrases (normalized) used to trigger this curated entity */
  triggers: string[];
}

/**
 * Curated, extensible Iraqi, Arab & Global Entity Knowledge Base.
 * Prioritizes Iraqi presidents, PMs, kings, poets, thinkers, artists, monuments & events.
 */
export const CURATED_ENTITIES: CuratedEntityEntry[] = [
  // ---------- Iraqi Historical Political Leaders ----------
  {
    id: 'abd_al_karim_qasim',
    kind: 'person',
    canonicalAr: 'عبد الكريم قاسم',
    canonicalEn: 'Abd al-Karim Qasim',
    canonicalFr: 'Abdel Karim Kassem',
    arabicAliases: ['عبدالكريم قاسم', 'الزعيم عبد الكريم قاسم', 'الزعيم قاسم', 'عبد الكريم قاسم الزعيم'],
    englishAliases: [
      'Abdul Karim Qasim',
      'Abd al-Karim Qasim',
      'Abdel Karim Kassem',
      'Abdulkarim Qasim',
      'Abdul-Karim Qassem',
      'General Qasim Iraq',
      'Abd al-Karim Qassem',
    ],
    otherAliases: ['Abd al-Karim Kassim'],
    period: '1914–1963',
    contextAr: 'رئيس الوزراء العراقي الأسبق وقائد ثورة 14 تموز 1958 ومؤسس الجمهورية العراقية الأولى.',
    disambiguationNoteAr: 'يُميَّز عن قاسم أمين، قاسم سليماني، وقاسم بن محمد أو أي شخصيات أخرى تحمل اسم قاسم أو عبد الكريم.',
    keywords: ['رئيس الوزراء العراقي', 'ثورة 14 تموز', 'العراق 1958', 'الزعيم', 'Prime Minister of Iraq', '1958 revolution'],
    excludeTerms: [
      'soleimani', 'قاسم سليماني', 'سليماني', 'qasim amin', 'قاسم امين', 'amin',
      'qasim razvi', 'muhammad bin qasim', 'محمد بن القاسم', 'qasim sultan',
      'mir qasim', 'qasim khan', 'qasim shah', 'imran khan', 'karim benzema',
      'benzema', 'karim khan', 'aga khan', 'karim wade', 'kareem abdul jabbar', 'abdul-jabbar',
    ],
    commonsCategories: ['Abd al-Karim Qasim'],
    wikiArTitle: 'عبد الكريم قاسم',
    wikiEnTitle: 'Abd al-Karim Qasim',
    wikiFrTitle: 'Abdel Karim Kassem',
    wikidataId: 'Q294339',
    anchorTokenGroups: [
      ['عبد الكريم قاسم', 'عبدالكريم قاسم'],
      ['abd al karim qasim', 'abdul karim qasim', 'abdel karim kassem', 'abdulkarim qasim', 'abd al karim qassem', 'abdel karim qasim', 'abdul karim qassem', 'abd al karim kassim'],
      ['kassem', 'qassem'],
    ],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: [
      'عبد الكريم قاسم', 'عبدالكريم قاسم', 'الزعيم عبد الكريم قاسم', 'عبد الكريم قاسم العراق',
      'abdul karim qasim', 'abd al karim qasim', 'abdel karim kassem', 'abdulkarim qasim', 'abd al karim qassem', 'abdul karim qassem',
    ],
  },
  {
    id: 'faisal_i_iraq',
    kind: 'person',
    canonicalAr: 'الملك فيصل الأول',
    canonicalEn: 'Faisal I of Iraq',
    canonicalFr: 'Fayçal Ier d\'Irak',
    arabicAliases: ['فيصل الأول', 'فيصل الاول', 'الملك فيصل الاول', 'فيصل بن الحسين', 'الملك فيصل الأول ملك العراق', 'الملك فيصل الأول العراق'],
    englishAliases: ['Faisal I of Iraq', 'King Faisal I of Iraq', 'Faisal ibn al-Hussein', 'Feisal I of Iraq', 'King Feisal'],
    period: '1883–1933',
    contextAr: 'أول ملوك المملكة العراقية (1921–1933) وأحد قادة الثورة العربية الكبرى.',
    disambiguationNoteAr: 'يُميَّز عن الملك فيصل بن عبد العزيز (السعودية) وعن حفيده الملك فيصل الثاني.',
    keywords: ['ملك العراق', 'المملكة العراقية', 'فيصل بن الحسين', 'King of Iraq', 'Hashemite'],
    excludeTerms: [
      'faisal of saudi arabia', 'bin abdulaziz', 'فيصل بن عبد العزيز', 'بن عبدالعزيز', 'saudi',
      'faisal ii', 'فيصل الثاني', 'faisal mosque', 'faisalabad', 'king faisal foundation',
    ],
    commonsCategories: ['Faisal I of Iraq'],
    wikiArTitle: 'فيصل الأول',
    wikiEnTitle: 'Faisal I of Iraq',
    wikiFrTitle: 'Fayçal Ier d\'Irak',
    wikidataId: 'Q180778',
    anchorTokenGroups: [
      ['فيصل الاول', 'فيصل الأول', 'فيصل بن الحسين'],
      ['faisal i', 'feisal i', 'faisal 1', 'faisal ibn hussein', 'faisal ibn al hussein', 'faycal ier'],
      ['king faisal iraq', 'faisal iraq 1921', 'faisal iraq 1933'],
    ],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: [
      'الملك فيصل الاول', 'فيصل الاول', 'فيصل بن الحسين', 'الملك فيصل الاول العراق', 'فيصل الاول العراق',
      'faisal i of iraq', 'king faisal i', 'faisal i', 'feisal i of iraq', 'faisal ibn al hussein',
    ],
  },
  {
    id: 'faisal_ii_iraq',
    kind: 'person',
    canonicalAr: 'الملك فيصل الثاني',
    canonicalEn: 'Faisal II of Iraq',
    canonicalFr: 'Fayçal II d\'Irak',
    arabicAliases: ['فيصل الثاني', 'الملك فيصل الثاني ملك العراق'],
    englishAliases: ['Faisal II of Iraq', 'King Faisal II', 'Feisal II'],
    period: '1935–1958',
    contextAr: 'آخر ملوك المملكة العراقية (1939–1958).',
    excludeTerms: ['faisal i of iraq', 'فيصل الاول', 'saudi'],
    keywords: ['ملك العراق', 'المملكة العراقية', 'King of Iraq'],
    commonsCategories: ['Faisal II of Iraq'],
    wikiArTitle: 'فيصل الثاني',
    wikiEnTitle: 'Faisal II of Iraq',
    wikidataId: 'Q217121',
    anchorTokenGroups: [['فيصل الثاني'], ['faisal ii', 'feisal ii', 'faycal ii']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['الملك فيصل الثاني', 'فيصل الثاني', 'faisal ii of iraq', 'king faisal ii'],
  },
  {
    id: 'king_ghazi_iraq',
    kind: 'person',
    canonicalAr: 'الملك غازي',
    canonicalEn: 'Ghazi of Iraq',
    canonicalFr: 'Ghazi d\'Irak',
    arabicAliases: ['غازي الأول', 'الملك غازي ملك العراق', 'غازي بن فيصل'],
    englishAliases: ['Ghazi of Iraq', 'King Ghazi', 'Ghazi I of Iraq'],
    period: '1912–1939',
    contextAr: 'ثاني ملوك المملكة العراقية (1933–1939).',
    excludeTerms: ['gaziantep', 'ghaziabad', 'mustafa kemal'],
    keywords: ['ملك العراق', 'المملكة العراقية', 'King of Iraq'],
    commonsCategories: ['Ghazi of Iraq'],
    wikiArTitle: 'غازي الأول',
    wikiEnTitle: 'Ghazi of Iraq',
    wikidataId: 'Q311002',
    anchorTokenGroups: [['الملك غازي', 'غازي الاول', 'غازي بن فيصل'], ['ghazi of iraq', 'king ghazi']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['الملك غازي', 'غازي الاول', 'ghazi of iraq', 'king ghazi'],
  },
  {
    id: 'nuri_al_said',
    kind: 'person',
    canonicalAr: 'نوري السعيد',
    canonicalEn: 'Nuri al-Said',
    canonicalFr: 'Nouri Saïd',
    arabicAliases: ['نوري باشا السعيد', 'نوري سعيد', 'الباشا نوري السعيد'],
    englishAliases: ['Nuri al-Said', 'Nuri Pasha al-Said', 'Nuri as-Said', 'Nuri al-Saeed', 'Nouri al-Said'],
    period: '1888–1958',
    contextAr: 'سياسي عراقي بارز ورئيس وزراء العراق لعدة دورات في العهد الملكي.',
    disambiguationNoteAr: 'يُميَّز عن شخصيات أخرى تحمل اسم نوري أو سعيد.',
    keywords: ['رئيس الوزراء العراقي', 'العهد الملكي', 'حلف بغداد', 'Prime Minister of Iraq'],
    excludeTerms: ['nuri bilge ceylan', 'nuri sahin', 'bilge ceylan', 'edward said', 'ادوارد سعيد', 'qasim said'],
    commonsCategories: ['Nuri al-Said'],
    wikiArTitle: 'نوري السعيد',
    wikiEnTitle: 'Nuri al-Said',
    wikiFrTitle: 'Nouri Saïd',
    wikidataId: 'Q335830',
    anchorTokenGroups: [
      ['نوري السعيد', 'نوري باشا السعيد', 'نوري سعيد'],
      ['nuri al said', 'nuri pasha', 'nuri as said', 'nuri al saeed', 'nouri al said', 'nouri said'],
    ],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['نوري السعيد', 'نوري باشا السعيد', 'نوري سعيد', 'nuri al said', 'nuri pasha al said', 'nuri as said', 'nuri al saeed'],
  },
  {
    id: 'abdul_salam_arif',
    kind: 'person',
    canonicalAr: 'عبد السلام عارف',
    canonicalEn: 'Abdul Salam Arif',
    arabicAliases: ['عبدالسلام عارف', 'الرئيس عبد السلام عارف'],
    englishAliases: ['Abdul Salam Arif', 'Abd al-Salam Arif', 'Abdul Salam Aref'],
    period: '1921–1966',
    contextAr: 'رئيس الجمهورية العراقية الأسبق (1963–1966).',
    excludeTerms: ['abdul rahman arif', 'عبد الرحمن عارف'],
    keywords: ['رئيس العراق', 'President of Iraq'],
    commonsCategories: ['Abdul Salam Arif'],
    wikiArTitle: 'عبد السلام عارف',
    wikiEnTitle: 'Abdul Salam Arif',
    wikidataId: 'Q317609',
    anchorTokenGroups: [['عبد السلام عارف', 'عبدالسلام عارف'], ['abdul salam arif', 'abd al salam arif', 'abdul salam aref']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['عبد السلام عارف', 'عبدالسلام عارف', 'abdul salam arif', 'abd al salam arif'],
  },
  {
    id: 'abdul_rahman_arif',
    kind: 'person',
    canonicalAr: 'عبد الرحمن عارف',
    canonicalEn: 'Abdul Rahman Arif',
    arabicAliases: ['عبدالرحمن عارف', 'الرئيس عبد الرحمن عارف'],
    englishAliases: ['Abdul Rahman Arif', 'Abd al-Rahman Arif', 'Abdul Rahman Aref'],
    period: '1916–2007',
    contextAr: 'رئيس الجمهورية العراقية الأسبق (1966–1968).',
    excludeTerms: ['abdul salam arif', 'عبد السلام عارف'],
    keywords: ['رئيس العراق', 'President of Iraq'],
    commonsCategories: ['Abdul Rahman Arif'],
    wikiArTitle: 'عبد الرحمن عارف',
    wikiEnTitle: 'Abdul Rahman Arif',
    anchorTokenGroups: [['عبد الرحمن عارف', 'عبدالرحمن عارف'], ['abdul rahman arif', 'abd al rahman arif', 'abdul rahman aref']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['عبد الرحمن عارف', 'عبدالرحمن عارف', 'abdul rahman arif', 'abd al rahman arif'],
  },
  {
    id: 'ahmed_hassan_al_bakr',
    kind: 'person',
    canonicalAr: 'أحمد حسن البكر',
    canonicalEn: 'Ahmed Hassan al-Bakr',
    arabicAliases: ['احمد حسن البكر', 'الرئيس أحمد حسن البكر'],
    englishAliases: ['Ahmed Hassan al-Bakr', 'Ahmad Hasan al-Bakr'],
    period: '1914–1982',
    contextAr: 'رئيس الجمهورية العراقية الأسبق (1968–1979).',
    excludeTerms: [],
    keywords: ['رئيس العراق', 'President of Iraq'],
    commonsCategories: ['Ahmed Hassan al-Bakr'],
    wikiArTitle: 'أحمد حسن البكر',
    wikiEnTitle: 'Ahmed Hassan al-Bakr',
    anchorTokenGroups: [['احمد حسن البكر'], ['ahmed hassan bakr', 'ahmad hasan bakr', 'al bakr']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['احمد حسن البكر', 'ahmed hassan al bakr', 'ahmad hasan al bakr'],
  },

  // ---------- Iraqi Poets, Writers, Thinkers & Artists ----------
  {
    id: 'al_jawahiri',
    kind: 'person',
    canonicalAr: 'محمد مهدي الجواهري',
    canonicalEn: 'Muhammad Mahdi al-Jawahiri',
    canonicalFr: 'Mohamed Mehdi al-Jawahiri',
    arabicAliases: ['الجواهري', 'شاعر العرب الأكبر', 'مهدي الجواهري'],
    englishAliases: ['Muhammad Mahdi al-Jawahiri', 'Mohammad Mahdi al-Jawahiri', 'Al-Jawahiri', 'Al Jawahiri Iraqi poet'],
    period: '1899–1997',
    contextAr: 'شاعر العرب الأكبر وأحد أبرز أعلام الشعر العربي الكلاسيكي الحديث في العراق.',
    disambiguationNoteAr: 'يُميَّز عن شخصيات أخرى تحمل لقب الجواهري أو اسم محمد مهدي.',
    keywords: ['شاعر عراقي', 'شاعر العرب الأكبر', 'الأدب العراقي', 'Iraqi poet'],
    excludeTerms: ['mohammed mahdi', 'mahdi army', 'al-mahdi'],
    commonsCategories: ['Muhammad Mahdi al-Jawahiri'],
    wikiArTitle: 'محمد مهدي الجواهري',
    wikiEnTitle: 'Muhammad Mahdi al-Jawahiri',
    wikidataId: 'Q1359203',
    anchorTokenGroups: [
      ['الجواهري', 'محمد مهدي الجواهري'],
      ['jawahiri', 'al jawahiri', 'al-jawahiri'],
    ],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['محمد مهدي الجواهري', 'الجواهري', 'شاعر العرب الاكبر', 'muhammad mahdi al jawahiri', 'al jawahiri', 'jawahiri'],
  },
  {
    id: 'muzaffar_al_nawab',
    kind: 'person',
    canonicalAr: 'مظفر النواب',
    canonicalEn: 'Muzaffar al-Nawab',
    canonicalFr: 'Mouzaffar al-Nawab',
    arabicAliases: ['الشاعر مظفر النواب', 'مظفر عبد المجيد النواب'],
    englishAliases: ['Muzaffar al-Nawab', 'Muthaffar al-Nawab', 'Muzaffar Nawab', 'Muzafar al-Nawab', 'Muthafar al-Nawab'],
    period: '1934–2022',
    contextAr: 'شاعر عراقي كبير عُرف بشعره السياسي والوجداني وبالقصيدة الشعبية والفصحى.',
    disambiguationNoteAr: 'يُميَّز عن النوّاب البرلمانيين وعن حكّام الهند التاريخيين بلقب (Nawab).',
    keywords: ['شاعر عراقي', 'الشعر العراقي', 'Iraqi poet'],
    excludeTerms: [
      'parliament', 'برلمان', 'مجلس النواب', 'elections', 'انتخابات',
      'bangash', 'mughal', 'bengal', 'farrukhabad', 'india', 'indian', 'pakistan',
      'hyderabad', 'oudh', 'awadh', 'deccan', 'bhopal', 'lucknow', 'jaipur', 'nawab of',
    ],
    commonsCategories: ['Muzaffar al-Nawab'],
    wikiArTitle: 'مظفر النواب',
    wikiEnTitle: 'Muzaffar al-Nawab',
    wikidataId: 'Q6944353',
    anchorTokenGroups: [
      ['مظفر النواب', 'مظفر عبد المجيد النواب'],
      ['muzaffar nawab', 'muthaffar nawab', 'muzafar nawab', 'mouzaffar nawab', 'muzaffar al nawab'],
    ],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['مظفر النواب', 'الشاعر مظفر النواب', 'muzaffar al nawab', 'muthaffar al nawab', 'muzaffar nawab', 'muzafar al nawab'],
  },
  {
    id: 'al_mutanabbi',
    kind: 'person',
    canonicalAr: 'أبو الطيب المتنبي',
    canonicalEn: 'Al-Mutanabbi',
    canonicalFr: 'Al-Mutanabbi',
    arabicAliases: ['المتنبي', 'المتنبي الشاعر', 'الشاعر المتنبي', 'أحمد بن الحسين المتنبي'],
    englishAliases: ['Al-Mutanabbi', 'Al Mutanabbi', 'Abu al-Tayyib al-Mutanabbi', 'Mutanabbi poet'],
    period: '915–965 م',
    contextAr: 'شاعر العربية الأكبر في العصر العباسي، وُلد في الكوفة بالعراق.',
    disambiguationNoteAr: 'عند البحث عن الشاعر تُعطى الأولوية لصوره التخيّلية وتمثاله على ضفة دجلة والمخطوطات، لا لصور شارع المتنبي وحدها.',
    keywords: ['شاعر عباسي', 'الكوفة', 'العصر العباسي', 'Abbasid poet', 'Arabic poetry'],
    excludeTerms: ['book fair', 'booksellers', 'friday market'],
    commonsCategories: ['Al-Mutanabbi'],
    wikiArTitle: 'أبو الطيب المتنبي',
    wikiEnTitle: 'Al-Mutanabbi',
    wikiFrTitle: 'Al-Mutanabbi',
    wikidataId: 'Q315429',
    anchorTokenGroups: [
      ['المتنبي', 'ابو الطيب المتنبي'],
      ['mutanabbi', 'al mutanabbi'],
    ],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['المتنبي', 'المتنبي الشاعر', 'الشاعر المتنبي', 'ابو الطيب المتنبي', 'al mutanabbi', 'mutanabbi'],
  },
  {
    id: 'mutanabbi_street',
    kind: 'place',
    canonicalAr: 'شارع المتنبي بغداد',
    canonicalEn: 'Al-Mutanabbi Street Baghdad',
    arabicAliases: ['شارع المتنبي', 'سوق الكتب شارع المتنبي'],
    englishAliases: ['Al-Mutanabbi Street', 'Mutanabbi Street Baghdad'],
    contextAr: 'الشارع الثقافي التاريخي في بغداد المعروف بمكتباته وسوق الكتب الأسبوعي.',
    keywords: ['بغداد', 'كتب', 'ثقافة', 'Baghdad books street'],
    excludeTerms: [],
    commonsCategories: ['Al-Mutanabbi Street'],
    wikiArTitle: 'شارع المتنبي (بغداد)',
    wikiEnTitle: 'Al-Mutanabbi Street',
    anchorTokenGroups: [['شارع المتنبي'], ['mutanabbi street']],
    isHistorical: false,
    isIraqiOrArab: true,
    triggers: ['شارع المتنبي', 'شارع المتنبي بغداد', 'al mutanabbi street', 'mutanabbi street'],
  },
  {
    id: 'badr_shakir_al_sayyab',
    kind: 'person',
    canonicalAr: 'بدر شاكر السياب',
    canonicalEn: 'Badr Shakir al-Sayyab',
    arabicAliases: ['السياب', 'الشاعر بدر شاكر السياب'],
    englishAliases: ['Badr Shakir al-Sayyab', 'Al-Sayyab Iraqi poet', 'Badr Shakir as-Sayyab'],
    period: '1926–1964',
    contextAr: 'رائد الشعر العربي الحر من البصرة (جيكور)، العراق.',
    keywords: ['شاعر عراقي', 'البصرة', 'الشعر الحر', 'Iraqi poet'],
    excludeTerms: [],
    commonsCategories: ['Badr Shakir al-Sayyab'],
    wikiArTitle: 'بدر شاكر السياب',
    wikiEnTitle: 'Badr Shakir al-Sayyab',
    anchorTokenGroups: [['بدر شاكر السياب', 'السياب'], ['sayyab', 'al sayyab']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['بدر شاكر السياب', 'السياب', 'badr shakir al sayyab', 'al sayyab'],
  },
  {
    id: 'nazik_al_malaika',
    kind: 'person',
    canonicalAr: 'نازك الملائكة',
    canonicalEn: 'Nazik al-Malaika',
    arabicAliases: ['الشاعرة نازك الملائكة'],
    englishAliases: ['Nazik al-Malaika', 'Nazik Al-Malaika Iraqi poet'],
    period: '1923–2007',
    contextAr: 'شاعرة وناقدة عراقية من روّاد الشعر الحر.',
    keywords: ['شاعرة عراقية', 'الشعر الحر', 'Iraqi poet'],
    excludeTerms: [],
    commonsCategories: ['Nazik al-Malaika'],
    wikiArTitle: 'نازك الملائكة',
    wikiEnTitle: 'Nazik al-Malaika',
    anchorTokenGroups: [['نازك الملايكه', 'نازك الملائكه'], ['nazik malaika', 'al malaika']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['نازك الملايكه', 'نازك الملائكه', 'nazik al malaika'],
  },
  {
    id: 'ali_al_wardi',
    kind: 'person',
    canonicalAr: 'علي الوردي',
    canonicalEn: 'Ali al-Wardi',
    arabicAliases: ['الدكتور علي الوردي', 'د علي الوردي'],
    englishAliases: ['Ali al-Wardi', 'Ali Al-Wardi Iraqi sociologist'],
    period: '1913–1995',
    contextAr: 'عالم اجتماع ومؤرخ عراقي بارز.',
    keywords: ['علم الاجتماع', 'العراق', 'Iraqi sociologist'],
    excludeTerms: [],
    commonsCategories: ['Ali al-Wardi'],
    wikiArTitle: 'علي الوردي',
    wikiEnTitle: 'Ali al-Wardi',
    anchorTokenGroups: [['علي الوردي'], ['ali wardi', 'al wardi']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['علي الوردي', 'الدكتور علي الوردي', 'ali al wardi'],
  },
  {
    id: 'jawad_saleem',
    kind: 'person',
    canonicalAr: 'جواد سليم',
    canonicalEn: 'Jawad Saleem',
    arabicAliases: ['الفنان جواد سليم', 'النحات جواد سليم'],
    englishAliases: ['Jawad Saleem', 'Jawad Salim Iraqi sculptor'],
    period: '1919–1961',
    contextAr: 'رائد الفن التشكيلي والنحت الحديث في العراق ومصمم نصب الحرية.',
    keywords: ['نحات عراقي', 'نصب الحرية', 'Iraqi sculptor'],
    excludeTerms: [],
    commonsCategories: ['Jawad Saleem'],
    wikiArTitle: 'جواد سليم',
    wikiEnTitle: 'Jawad Saleem',
    anchorTokenGroups: [['جواد سليم'], ['jawad saleem', 'jawad salim']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['جواد سليم', 'jawad saleem', 'jawad salim'],
  },
  {
    id: 'zaha_hadid',
    kind: 'person',
    canonicalAr: 'زها حديد',
    canonicalEn: 'Zaha Hadid',
    arabicAliases: ['المعمارية زها حديد'],
    englishAliases: ['Zaha Hadid', 'Zaha Hadid architect'],
    period: '1950–2016',
    contextAr: 'معمارية عراقية-بريطانية عالمية.',
    keywords: ['عمارة', 'architect'],
    excludeTerms: [],
    commonsCategories: ['Zaha Hadid'],
    wikiArTitle: 'زها حديد',
    wikiEnTitle: 'Zaha Hadid',
    anchorTokenGroups: [['زها حديد'], ['zaha hadid']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['زها حديد', 'zaha hadid'],
  },
  {
    id: 'maarouf_al_rusafi',
    kind: 'person',
    canonicalAr: 'معروف الرصافي',
    canonicalEn: 'Ma\'ruf al-Rusafi',
    arabicAliases: ['الرصافي', 'الشاعر معروف الرصافي'],
    englishAliases: ['Maruf al-Rusafi', 'Ma\'ruf al-Rusafi', 'Al-Rusafi Iraqi poet'],
    period: '1875–1945',
    contextAr: 'شاعر ومفكر عراقي بارز من بغداد.',
    keywords: ['شاعر عراقي', 'بغداد'],
    excludeTerms: [],
    commonsCategories: ['Ma\'ruf al-Rusafi'],
    wikiArTitle: 'معروف الرصافي',
    wikiEnTitle: 'Ma\'ruf al-Rusafi',
    anchorTokenGroups: [['معروف الرصافي', 'الرصافي'], ['rusafi', 'al rusafi']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['معروف الرصافي', 'maruf al rusafi', 'al rusafi'],
  },
  {
    id: 'jamil_sidqi_al_zahawi',
    kind: 'person',
    canonicalAr: 'جميل صدقي الزهاوي',
    canonicalEn: 'Jamil Sidqi al-Zahawi',
    arabicAliases: ['الزهاوي'],
    englishAliases: ['Jamil Sidqi al-Zahawi', 'Al-Zahawi'],
    period: '1863–1936',
    contextAr: 'شاعر وفيلسوف عراقي بارز.',
    keywords: ['شاعر عراقي', 'فيلسوف'],
    excludeTerms: [],
    commonsCategories: ['Jamil Sidqi al-Zahawi'],
    wikiArTitle: 'جميل صدقي الزهاوي',
    wikiEnTitle: 'Jamil Sidqi al-Zahawi',
    anchorTokenGroups: [['جميل صدقي الزهاوي', 'الزهاوي'], ['zahawi', 'al zahawi']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['جميل صدقي الزهاوي', 'الزهاوي', 'jamil sidqi al zahawi', 'zahawi'],
  },

  // ---------- Classical Philosophers, Physicians & Scientists ----------
  {
    id: 'ibn_sina',
    kind: 'person',
    canonicalAr: 'ابن سينا',
    canonicalEn: 'Avicenna (Ibn Sina)',
    canonicalFr: 'Avicenne',
    arabicAliases: ['أبو علي ابن سينا', 'الشيخ الرئيس', 'ابن سينا الطبيب', 'ابن سينا الفيلسوف'],
    englishAliases: ['Avicenna', 'Ibn Sina', 'Abu Ali Sina', 'Avicenna physician philosopher'],
    period: '980–1037 م',
    contextAr: 'فيلسوف وطبيب وعالم موسوعي من أعلام العصر الذهبي للحضارة الإسلامية (مؤلف القانون في الطب).',
    disambiguationNoteAr: 'يُميَّز عن المستشفيات أو الجامعات الحديثة المسماة باسم ابن سينا ما لم يُطلب ذلك صراحة.',
    keywords: ['القانون في الطب', 'فلسفة', 'طب', 'مخطوطة', 'Canon of Medicine', 'manuscript'],
    excludeTerms: [
      'hospital building', 'ibn sina university', 'school logo', 'clinic', 'pharmacy',
      'hotel', 'restaurant', 'football', 'soccer', 'street sign', 'مستشفي', 'عياده', 'صيدليه',
    ],
    commonsCategories: ['Avicenna'],
    wikiArTitle: 'ابن سينا',
    wikiEnTitle: 'Avicenna',
    wikiFrTitle: 'Avicenne',
    wikidataId: 'Q8011',
    anchorTokenGroups: [
      ['ابن سينا', 'الشيخ الرئيس', 'ابو علي سينا'],
      ['avicenna', 'ibn sina', 'avicenne', 'abu ali sina'],
    ],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['ابن سينا', 'ابو علي ابن سينا', 'الشيخ الرئيس', 'avicenna', 'ibn sina', 'avicenne'],
  },
  {
    id: 'ibn_al_haytham',
    kind: 'person',
    canonicalAr: 'ابن الهيثم',
    canonicalEn: 'Ibn al-Haytham',
    canonicalFr: 'Alhazen',
    arabicAliases: ['الحسن بن الهيثم'],
    englishAliases: ['Ibn al-Haytham', 'Alhazen', 'Alhacen'],
    period: '965–1040 م',
    contextAr: 'عالم البصريات والرياضيات والفيزياء وُلد في البصرة بالعراق.',
    keywords: ['البصريات', 'البصرة', 'optics'],
    excludeTerms: ['university', 'hospital'],
    commonsCategories: ['Ibn al-Haytham'],
    wikiArTitle: 'ابن الهيثم',
    wikiEnTitle: 'Ibn al-Haytham',
    anchorTokenGroups: [['ابن الهيثم'], ['ibn haytham', 'alhazen', 'alhacen']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['ابن الهيثم', 'الحسن بن الهيثم', 'ibn al haytham', 'alhazen'],
  },
  {
    id: 'al_khwarizmi',
    kind: 'person',
    canonicalAr: 'الخوارزمي',
    canonicalEn: 'Muhammad ibn Musa al-Khwarizmi',
    arabicAliases: ['محمد بن موسى الخوارزمي'],
    englishAliases: ['Al-Khwarizmi', 'Muhammad ibn Musa al-Khwarizmi'],
    period: '780–850 م',
    contextAr: 'عالم الرياضيات والفلك في بيت الحكمة ببغداد.',
    keywords: ['بيت الحكمة', 'رياضيات', 'بغداد'],
    excludeTerms: [],
    commonsCategories: ['Muhammad ibn Musa al-Khwarizmi'],
    wikiArTitle: 'محمد بن موسى الخوارزمي',
    wikiEnTitle: 'Muhammad ibn Musa al-Khwarizmi',
    anchorTokenGroups: [['الخوارزمي'], ['khwarizmi']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['الخوارزمي', 'محمد بن موسي الخوارزمي', 'al khwarizmi', 'khwarizmi'],
  },
  {
    id: 'ibn_khaldun',
    kind: 'person',
    canonicalAr: 'ابن خلدون',
    canonicalEn: 'Ibn Khaldun',
    canonicalFr: 'Ibn Khaldoun',
    arabicAliases: ['عبد الرحمن بن خلدون'],
    englishAliases: ['Ibn Khaldun', 'Ibn Khaldoun'],
    period: '1332–1406 م',
    contextAr: 'مؤرخ ومؤسس علم الاجتماع الحديث ومؤلف المقدمة.',
    keywords: ['المقدمة', 'تاريخ', 'علم الاجتماع'],
    excludeTerms: ['street', 'avenue', 'hotel'],
    commonsCategories: ['Ibn Khaldun'],
    wikiArTitle: 'ابن خلدون',
    wikiEnTitle: 'Ibn Khaldun',
    anchorTokenGroups: [['ابن خلدون'], ['ibn khaldun', 'ibn khaldoun']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['ابن خلدون', 'ibn khaldun', 'ibn khaldoun'],
  },
  {
    id: 'ibn_rushd',
    kind: 'person',
    canonicalAr: 'ابن رشد',
    canonicalEn: 'Averroes (Ibn Rushd)',
    canonicalFr: 'Averroès',
    arabicAliases: ['أبو الوليد بن رشد'],
    englishAliases: ['Averroes', 'Ibn Rushd'],
    period: '1126–1198 م',
    contextAr: 'فيلسوف وطبيب وقاضٍ أندلسي.',
    keywords: ['فلسفة', 'الأندلس', 'philosophy'],
    excludeTerms: ['hospital', 'lycee'],
    commonsCategories: ['Averroes'],
    wikiArTitle: 'ابن رشد',
    wikiEnTitle: 'Averroes',
    anchorTokenGroups: [['ابن رشد'], ['averroes', 'ibn rushd']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['ابن رشد', 'averroes', 'ibn rushd'],
  },
  {
    id: 'al_farabi',
    kind: 'person',
    canonicalAr: 'الفارابي',
    canonicalEn: 'Al-Farabi',
    arabicAliases: ['أبو نصر الفارابي', 'المعلم الثاني'],
    englishAliases: ['Al-Farabi', 'Alpharabius'],
    period: '872–950 م',
    contextAr: 'فيلسوف وموسيقي عاش في بغداد ودمشق.',
    keywords: ['فلسفة', 'بغداد'],
    excludeTerms: ['university', 'kazakh national'],
    commonsCategories: ['Al-Farabi'],
    wikiArTitle: 'الفارابي',
    wikiEnTitle: 'Al-Farabi',
    anchorTokenGroups: [['الفارابي'], ['farabi', 'alpharabius']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['الفارابي', 'al farabi', 'farabi'],
  },
  {
    id: 'mahmoud_darwish',
    kind: 'person',
    canonicalAr: 'محمود درويش',
    canonicalEn: 'Mahmoud Darwish',
    arabicAliases: ['الشاعر محمود درويش'],
    englishAliases: ['Mahmoud Darwish', 'Mahmud Darwish'],
    period: '1941–2008',
    contextAr: 'شاعر فلسطيني وعربي كبير.',
    keywords: ['شاعر', 'فلسطين'],
    excludeTerms: [],
    commonsCategories: ['Mahmoud Darwish'],
    wikiArTitle: 'محمود درويش',
    wikiEnTitle: 'Mahmoud Darwish',
    anchorTokenGroups: [['محمود درويش'], ['mahmoud darwish', 'mahmud darwish']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['محمود درويش', 'mahmoud darwish'],
  },
  {
    id: 'naguib_mahfouz',
    kind: 'person',
    canonicalAr: 'نجيب محفوظ',
    canonicalEn: 'Naguib Mahfouz',
    arabicAliases: ['الأديب نجيب محفوظ'],
    englishAliases: ['Naguib Mahfouz', 'Nagib Mahfouz'],
    period: '1911–2006',
    contextAr: 'روائي مصري حائز على جائزة نوبل في الأدب.',
    keywords: ['نوبل', 'رواية', 'مصر'],
    excludeTerms: [],
    commonsCategories: ['Naguib Mahfouz'],
    wikiArTitle: 'نجيب محفوظ',
    wikiEnTitle: 'Naguib Mahfouz',
    anchorTokenGroups: [['نجيب محفوظ'], ['naguib mahfouz', 'nagib mahfouz']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['نجيب محفوظ', 'naguib mahfouz'],
  },
  {
    id: 'taha_hussein',
    kind: 'person',
    canonicalAr: 'طه حسين',
    canonicalEn: 'Taha Hussein',
    arabicAliases: ['عميد الأدب العربي'],
    englishAliases: ['Taha Hussein', 'Taha Husayn'],
    period: '1889–1973',
    contextAr: 'أديب وناقد ومفكر مصري.',
    keywords: ['عميد الأدب العربي', 'مصر'],
    excludeTerms: [],
    commonsCategories: ['Taha Hussein'],
    wikiArTitle: 'طه حسين',
    wikiEnTitle: 'Taha Hussein',
    anchorTokenGroups: [['طه حسين'], ['taha hussein', 'taha husayn']],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: ['طه حسين', 'taha hussein'],
  },

  // ---------- Iraqi Historical Events & Iconic Monuments / Places ----------
  {
    id: '14_july_revolution_iraq',
    kind: 'event',
    canonicalAr: 'ثورة 14 تموز العراقية',
    canonicalEn: '14 July Revolution Iraq',
    canonicalFr: 'Révolution irakienne du 14 juillet 1958',
    arabicAliases: ['ثورة 14 تموز', 'ثورة ١٤ تموز', 'انقلاب 14 تموز 1958', 'ثورة تموز 1958', 'ثورة 14 تموز 1958'],
    englishAliases: [
      '14 July Revolution',
      '14 July Revolution Iraq',
      '1958 Iraqi coup d\'état',
      '1958 Iraqi revolution',
      'July 14 1958 Iraq',
    ],
    period: '14 تموز / يوليو 1958',
    contextAr: 'حدث تاريخي مفصلي في العراق أطاح بالنظام الملكي وأسس الجمهورية العراقية بقيادة عبد الكريم قاسم والضباط الأحرار.',
    disambiguationNoteAr: 'يُميَّز عن يوم الباستيل الفرنسي (14 يوليو في فرنسا).',
    keywords: ['1958', 'بغداد', 'الجمهورية العراقية', 'عبد الكريم قاسم', 'Iraq 1958', 'baghdad'],
    excludeTerms: ['bastille', 'france', 'paris', 'فرنسا', 'باريس', 'french revolution', 'eiffel', 'macron', 'chateau'],
    commonsCategories: ['14 July Revolution', '1958 in Iraq'],
    wikiArTitle: 'ثورة 14 تموز 1958',
    wikiEnTitle: '14 July Revolution',
    wikiFrTitle: 'Révolution irakienne du 14 juillet 1958',
    wikidataId: 'Q215763',
    anchorTokenGroups: [
      ['14 تموز', 'ثوره 14 تموز', 'ثوره تموز', '١٤ تموز', 'انقلاب 14 تموز'],
      ['14 july revolution', 'july 14 1958', '1958 iraqi revolution', '1958 iraqi coup', 'coup iraq 1958', 'revolution irakienne', '14 july 1958'],
    ],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: [
      'ثوره 14 تموز العراقيه', 'ثوره 14 تموز', 'ثوره تموز 1958', 'ثوره ١٤ تموز', '14 تموز العراقيه',
      '14 july revolution', '14 july revolution iraq', '1958 iraqi revolution', '1958 iraqi coup',
    ],
  },
  {
    id: 'monument_of_freedom_baghdad',
    kind: 'monument',
    canonicalAr: 'نصب الحرية بغداد',
    canonicalEn: 'Monument of Freedom, Baghdad',
    canonicalFr: 'Monument de la Liberté Bagdad',
    arabicAliases: ['نصب الحرية', 'نصب الحريه', 'نصب الحرية في ساحة التحرير', 'تمثال الحرية بغداد'],
    englishAliases: [
      'Monument of Freedom Baghdad',
      'Freedom Monument Baghdad',
      'Al-Hurriyah Monument Baghdad',
      'Tahrir Square Freedom Monument Iraq',
      'Jawad Saleem Monument of Freedom',
    ],
    period: '1961 — ساحة التحرير، بغداد',
    contextAr: 'أشهر نصب تذكاري في بغداد صممه النحات جواد سليم في ساحة التحرير لتخليد تاريخ العراق الحديث.',
    disambiguationNoteAr: 'يُميَّز عن تمثال الحرية في نيويورك أو نصب الحرية في مدن أخرى.',
    keywords: ['جواد سليم', 'ساحة التحرير', 'بغداد', 'Jawad Saleem', 'Tahrir Square', 'Baghdad'],
    excludeTerms: [
      'statue of liberty', 'new york', 'nyc', 'ellis island', 'liberty island', 'america',
      'usa', 'budapest', 'riga', 'latvia', 'ukraine', 'kyiv', 'tbilisi', 'georgia',
      'taiwan', 'sofia', 'cairo tahrir', 'نيويورك', 'امريكا',
    ],
    commonsCategories: ['Freedom Monument (Baghdad)', 'Tahrir Square, Baghdad'],
    wikiArTitle: 'نصب الحرية (بغداد)',
    wikiEnTitle: 'Freedom Monument, Baghdad',
    wikidataId: 'Q5500592',
    anchorTokenGroups: [
      ['نصب الحريه', 'جواد سليم', 'ساحه التحرير بغداد'],
      ['freedom monument baghdad', 'monument of freedom baghdad', 'freedom monument, baghdad', 'al hurriyah', 'jawad saleem', 'tahrir square baghdad'],
      ['freedom monument iraq', 'monument baghdad'],
    ],
    isHistorical: false,
    isIraqiOrArab: true,
    triggers: [
      'نصب الحريه بغداد', 'نصب الحريه', 'نصب الحريه في بغداد', 'نصب الحريه ساحه التحرير',
      'monument of freedom baghdad', 'freedom monument baghdad', 'freedom monument, baghdad',
    ],
  },
  {
    id: 'old_baghdad',
    kind: 'historical_topic',
    canonicalAr: 'بغداد القديمة',
    canonicalEn: 'Old Baghdad',
    canonicalFr: 'Bagdad historique',
    arabicAliases: ['بغداد التاريخية', 'بغداد قديماً', 'بغداد في القرن العشرين', 'تراث بغداد القديم', 'صور بغداد القديمة'],
    englishAliases: [
      'Old Baghdad',
      'Historic Baghdad',
      'Baghdad 1920s 1930s 1950s',
      'Baghdad historical photographs',
      'Al-Rasheed Street historic Baghdad',
    ],
    period: 'القرن التاسع عشر ومنتصف القرن العشرين',
    contextAr: 'صور أرشيفية وتاريخية لبغداد القديمة، شارع الرشيد، الجسر العتيق، الشناشيل، ونهر دجلة.',
    keywords: ['شارع الرشيد', 'الشناشيل', 'دجلة', 'أرشيف بغداد', 'Baghdad old', 'Baghdad 19', 'Baghdad 18', 'Tigris'],
    excludeTerms: ['war 2003', 'bomb', 'airstrike', 'modern mall', 'green zone soldier', 'us army tank'],
    commonsCategories: ['Historical images of Baghdad', 'History of Baghdad', 'Al-Rasheed Street'],
    wikiArTitle: 'تاريخ بغداد',
    wikiEnTitle: 'History of Baghdad',
    anchorTokenGroups: [
      ['بغداد', 'الرشيد', 'دجله', 'المستنصريه', 'القصر العباسي'],
      ['baghdad'],
    ],
    isHistorical: true,
    isIraqiOrArab: true,
    triggers: [
      'بغداد القديمه', 'بغداد التاريخيه', 'صور بغداد القديمه', 'تاريخ بغداد', 'تراث بغداد',
      'old baghdad', 'historic baghdad', 'historical baghdad', 'history of baghdad', 'baghdad old photos',
    ],
  },
];

export function matchCuratedEntity(rawQuery: string): CuratedEntityEntry | null {
  const norm = normalizeArabicEntity(rawQuery);
  const normLight = normalizeSearchText(rawQuery);
  if (!norm) return null;

  // Strip generic leading prefixes like "صورة" / "صور" / "الملك" when testing exact triggers
  const tokens = normLight.split(' ').filter(Boolean);
  const strippedLight = tokens.filter((t) => !ARABIC_TITLE_PREFIXES.has(t)).join(' ');
  const strippedNorm = normalizeArabicEntity(strippedLight);

  let best: { entry: CuratedEntityEntry; score: number } | null = null;
  for (const entry of CURATED_ENTITIES) {
    for (const trig of entry.triggers) {
      const tNorm = normalizeArabicEntity(trig);
      if (!tNorm) continue;
      if (norm === tNorm || strippedNorm === tNorm) {
        const s = 1000 + tNorm.length;
        if (!best || s > best.score) best = { entry, score: s };
      } else if (tNorm.length >= 5 && (norm.includes(tNorm) || normLight.includes(normalizeSearchText(trig)))) {
        const s = 500 + tNorm.length;
        if (!best || s > best.score) best = { entry, score: s };
      }
    }
    // Check English/French canonical names & aliases directly
    const altNames = [
      entry.canonicalAr,
      entry.canonicalEn,
      entry.canonicalFr || '',
      ...entry.arabicAliases,
      ...entry.englishAliases,
      ...(entry.otherAliases || []),
    ];
    for (const alt of altNames) {
      const aNorm = normalizeArabicEntity(alt);
      if (!aNorm || aNorm.length < 4) continue;
      if (norm === aNorm) {
        const s = 950 + aNorm.length;
        if (!best || s > best.score) best = { entry, score: s };
      } else if (aNorm.length >= 7 && norm.includes(aNorm)) {
        const s = 450 + aNorm.length;
        if (!best || s > best.score) best = { entry, score: s };
      }
    }
  }
  return best?.entry || null;
}

async function fetchSafeJson<T>(url: string): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), RESOLVER_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: ctrl.signal,
    });
    const parsed = await readResponseJsonSafely<T>(res);
    return parsed.ok && parsed.data ? parsed.data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface LiveWikidataResolution {
  wikidataId?: string;
  labelAr?: string;
  labelEn?: string;
  labelFr?: string;
  descAr?: string;
  descEn?: string;
  aliasesAr: string[];
  aliasesEn: string[];
  aliasesFr: string[];
  commonsCategory?: string;
  wikiArTitle?: string;
  wikiEnTitle?: string;
  wikiFrTitle?: string;
  entityKind?: ResolvedEntityKind;
  isHistorical?: boolean;
  isIraqiOrArab?: boolean;
}

function inferKindFromDescription(desc: string): ResolvedEntityKind {
  const d = desc.toLowerCase();
  if (/(born|died|politician|prime minister|president|king|poet|writer|author|scholar|physician|philosopher|artist|sculptor|painter|singer|actor|leader|general|military|سياسي|رئيس|ملك|شاعر|اديب|فنان|فيلسوف|طبيب|عالم|مفكر|مؤرخ|نحات|قائد)/.test(d)) {
    return 'person';
  }
  if (/(monument|statue|memorial|sculpture|tower|gate|mosque|citadel|palace|madrasah|نصب|تمثال|معلم|برج|بوابه|جامع|مسجد|قلعه|قصر|مدرسه)/.test(d)) {
    return 'monument';
  }
  if (/(revolution|coup|war|battle|uprising|treaty|massacre|event|ثوره|انقلاب|حرب|معركه|انتفاضه|معاهده|حدث)/.test(d)) {
    return 'event';
  }
  if (/(city|town|country|river|province|governorate|square|street|district|region|مدينه|دوله|نهر|محافظه|ساحه|شارع|اقليم)/.test(d)) {
    return 'place';
  }
  if (/(history of|ancient|century|era|empire|dynasty|تاريخ|حضاره|قرن|عصر|امبراطوريه|سلاله)/.test(d)) {
    return 'historical_topic';
  }
  return 'theme';
}

/**
 * Queries Wikipedia AR/EN + Wikidata API (keyless, fast) to discover exact cross-language
 * entity identity, canonical English/French labels, aliases, and Commons Category (P373).
 */
async function resolveViaWikidataLive(query: string): Promise<LiveWikidataResolution | null> {
  const clean = query.trim();
  if (clean.length < 2) return null;
  const isAr = isArabicScript(clean);
  const lang = isAr ? 'ar' : 'en';

  // Step 1: Search Wikipedia in the query language to get the most accurate encyclopedic match
  const wpSearchUrl =
    `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*` +
    `&list=search&srsearch=${encodeURIComponent(clean)}&srlimit=3&srprop=snippet`;
  const wpSearch = await fetchSafeJson<{
    query?: { search?: Array<{ title?: string; snippet?: string }> };
  }>(wpSearchUrl);

  const topTitle = wpSearch?.query?.search?.[0]?.title;
  let wikidataId: string | undefined;
  let wikiArTitle: string | undefined = isAr ? topTitle : undefined;
  let wikiEnTitle: string | undefined = !isAr ? topTitle : undefined;
  let wikiFrTitle: string | undefined;

  if (topTitle) {
    const propsUrl =
      `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*` +
      `&titles=${encodeURIComponent(topTitle)}&prop=pageprops|langlinks&ppprop=wikibase_item&lllimit=50&redirects=1`;
    const propsData = await fetchSafeJson<{
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            pageprops?: { wikibase_item?: string };
            langlinks?: Array<{ lang?: string; '*'?: string }>;
          }
        >;
      };
    }>(propsUrl);
    const page = Object.values(propsData?.query?.pages || {})[0];
    if (page) {
      wikidataId = page.pageprops?.wikibase_item;
      if (isAr) wikiArTitle = page.title || wikiArTitle;
      else wikiEnTitle = page.title || wikiEnTitle;
      for (const ll of page.langlinks || []) {
        if (ll.lang === 'en' && ll['*']) wikiEnTitle = ll['*'];
        if (ll.lang === 'ar' && ll['*']) wikiArTitle = ll['*'];
        if (ll.lang === 'fr' && ll['*']) wikiFrTitle = ll['*'];
      }
    }
  }

  // Fallback directly to Wikidata wbsearchentities if Wikipedia didn't return a QID
  if (!wikidataId) {
    const wdSearchUrl =
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*` +
      `&language=${lang}&uselang=${lang}&type=item&limit=3&search=${encodeURIComponent(clean)}`;
    const wdSearch = await fetchSafeJson<{
      search?: Array<{ id?: string; label?: string; description?: string }>;
    }>(wdSearchUrl);
    wikidataId = wdSearch?.search?.[0]?.id;
  }

  if (!wikidataId) {
    if (!wikiArTitle && !wikiEnTitle) return null;
    return {
      wikiArTitle,
      wikiEnTitle,
      wikiFrTitle,
      aliasesAr: [],
      aliasesEn: [],
      aliasesFr: [],
    };
  }

  // Step 2: Fetch canonical labels, descriptions, aliases, sitelinks & P373 Commons category
  const wdEntityUrl =
    `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*` +
    `&ids=${encodeURIComponent(wikidataId)}&languages=ar|en|fr&props=labels|descriptions|aliases|claims|sitelinks`;
  const wdData = await fetchSafeJson<{
    entities?: Record<
      string,
      {
        labels?: Record<string, { value?: string }>;
        descriptions?: Record<string, { value?: string }>;
        aliases?: Record<string, Array<{ value?: string }>>;
        sitelinks?: Record<string, { title?: string }>;
        claims?: {
          P373?: Array<{ mainsnak?: { datavalue?: { value?: string } } }>;
          P31?: Array<{ mainsnak?: { datavalue?: { value?: { id?: string } } } }>;
        };
      }
    >;
  }>(wdEntityUrl);

  const entity = wdData?.entities?.[wikidataId];
  if (!entity) return null;

  const labelAr = entity.labels?.ar?.value || wikiArTitle;
  const labelEn = entity.labels?.en?.value || wikiEnTitle;
  const labelFr = entity.labels?.fr?.value || wikiFrTitle;
  const descAr = entity.descriptions?.ar?.value || '';
  const descEn = entity.descriptions?.en?.value || '';
  const commonsCategory = entity.claims?.P373?.[0]?.mainsnak?.datavalue?.value;
  const p31Ids = new Set(
    (entity.claims?.P31 || [])
      .map((c) => c.mainsnak?.datavalue?.value?.id)
      .filter((x): x is string => Boolean(x))
  );

  let entityKind: ResolvedEntityKind = inferKindFromDescription(`${descAr} ${descEn}`);
  if (p31Ids.has('Q5')) entityKind = 'person';
  else if (p31Ids.has('Q4989906') || p31Ids.has('Q179700')) entityKind = 'monument';
  else if (p31Ids.has('Q1190554') || p31Ids.has('Q10931') || p31Ids.has('Q198')) entityKind = 'event';
  else if (p31Ids.has('Q515') || p31Ids.has('Q6256') || p31Ids.has('Q4022')) entityKind = 'place';

  const combinedDesc = `${descAr} ${descEn} ${labelAr || ''} ${labelEn || ''}`.toLowerCase();
  const isIraqiOrArab = /(iraq|baghdad|basra|mosul|arab|egypt|syria|lebanon|palestine|jordan|islamic|abbasid|عراق|بغداد|عرب|مصر|سوري|لبنان|فلسطين|اردن|عباسي|مسلم)/.test(
    combinedDesc
  );
  const isHistorical =
    entityKind === 'event' ||
    entityKind === 'historical_topic' ||
    /\b(1\d{3}|[6-9]\d{2})\b/.test(combinedDesc);

  return {
    wikidataId,
    labelAr,
    labelEn,
    labelFr,
    descAr,
    descEn,
    aliasesAr: (entity.aliases?.ar || []).map((a) => a.value || '').filter(Boolean),
    aliasesEn: (entity.aliases?.en || []).map((a) => a.value || '').filter(Boolean),
    aliasesFr: (entity.aliases?.fr || []).map((a) => a.value || '').filter(Boolean),
    commonsCategory,
    wikiArTitle: entity.sitelinks?.arwiki?.title || wikiArTitle,
    wikiEnTitle: entity.sitelinks?.enwiki?.title || wikiEnTitle,
    wikiFrTitle: entity.sitelinks?.frwiki?.title || wikiFrTitle,
    entityKind,
    isHistorical,
    isIraqiOrArab,
  };
}

function buildDynamicAnchorGroups(names: string[]): string[][] {
  const groups: string[][] = [];
  for (const name of names) {
    const norm = normalizeSearchText(name);
    if (!norm || norm.length < 3) continue;
    // Strip parenthetical qualifiers like "(Baghdad)"
    const clean = norm.replace(/\([^)]*\)/g, '').trim();
    if (!clean) continue;
    groups.push([clean]);
    const collapsed = normalizeArabicEntity(clean);
    if (collapsed && collapsed !== clean && collapsed.length >= 4) {
      groups.push([collapsed]);
    }
  }
  return groups.slice(0, 12);
}

/**
 * Full entity understanding pipeline executed BEFORE querying any image source.
 * Combines curated Iraqi/Arab/Global entity knowledge base + optional live Wikidata resolution.
 */
export async function resolveSearchEntity(params: {
  query: string;
  overrideEntityName?: string;
  overrideQueries?: string[];
  enableLiveWikidata?: boolean;
}): Promise<ResolvedSearchEntity> {
  const originalQuery = String(params.query || '').trim();
  const effectiveQuery = String(params.overrideEntityName || originalQuery).trim();
  const enableLive = params.enableLiveWikidata !== false;

  const curated = matchCuratedEntity(effectiveQuery) || matchCuratedEntity(originalQuery);
  const live = enableLive ? await resolveViaWikidataLive(effectiveQuery) : null;

  if (curated) {
    const commonsCategories = uniqueStrings([
      ...curated.commonsCategories,
      live?.commonsCategory,
    ], 6);

    const arAliases = uniqueStrings([
      ...curated.arabicAliases,
      live?.labelAr,
      ...(live?.aliasesAr || []),
    ], 10);

    const enAliases = uniqueStrings([
      ...curated.englishAliases,
      live?.labelEn,
      ...(live?.aliasesEn || []),
    ], 12);

    const frAliases = uniqueStrings([
      curated.canonicalFr,
      live?.labelFr,
      ...(live?.aliasesFr || []),
    ], 6);

    const overrideList = (params.overrideQueries || []).map((q) => String(q || '').trim()).filter(Boolean);

    const searchQueriesEn = uniqueStrings([
      ...overrideList.filter((q) => /[A-Za-z]{2,}/.test(q)),
      curated.canonicalEn,
      ...curated.englishAliases.slice(0, 3),
      live?.labelEn,
    ], 6);

    const searchQueriesAr = uniqueStrings([
      ...overrideList.filter((q) => isArabicScript(q)),
      curated.canonicalAr,
      ...curated.arabicAliases.slice(0, 2),
      isArabicScript(effectiveQuery) ? effectiveQuery : undefined,
    ], 5);

    const searchQueriesFr = uniqueStrings([
      curated.canonicalFr,
      live?.labelFr,
    ], 3);

    return {
      originalQuery,
      entityKind: curated.kind,
      entityKindLabelAr: ENTITY_KIND_LABELS_AR[curated.kind],
      canonicalAr: curated.canonicalAr,
      canonicalEn: curated.canonicalEn,
      canonicalFr: curated.canonicalFr || live?.labelFr,
      arabicAliases: arAliases,
      englishAliases: enAliases,
      otherAliases: uniqueStrings([...(curated.otherAliases || []), ...frAliases], 8),
      historicalPeriod: curated.period,
      contextAr: curated.contextAr,
      disambiguationNoteAr: curated.disambiguationNoteAr,
      keywords: curated.keywords,
      excludeTerms: curated.excludeTerms,
      commonsCategories,
      wikiArTitle: curated.wikiArTitle || live?.wikiArTitle,
      wikiEnTitle: curated.wikiEnTitle || live?.wikiEnTitle,
      wikiFrTitle: curated.wikiFrTitle || live?.wikiFrTitle,
      wikidataId: curated.wikidataId || live?.wikidataId,
      searchQueriesAr,
      searchQueriesEn,
      searchQueriesFr,
      anchorTokenGroups: curated.anchorTokenGroups,
      isHistorical: curated.isHistorical,
      isIraqiOrArab: curated.isIraqiOrArab,
      resolutionSource: live ? 'curated+wikidata' : 'curated',
      resolutionConfidence: 'high',
    };
  }

  if (live && (live.labelEn || live.labelAr)) {
    const kind = live.entityKind || 'theme';
    const canonicalAr = live.labelAr || (isArabicScript(effectiveQuery) ? effectiveQuery : live.labelEn || effectiveQuery);
    const canonicalEn = live.labelEn || live.wikiEnTitle || effectiveQuery;
    const canonicalFr = live.labelFr;

    const arAliases = uniqueStrings([canonicalAr, live.wikiArTitle, ...live.aliasesAr], 8);
    const enAliases = uniqueStrings([canonicalEn, live.wikiEnTitle, ...live.aliasesEn], 10);
    const frAliases = uniqueStrings([canonicalFr, live.wikiFrTitle, ...live.aliasesFr], 4);

    const anchorGroups = buildDynamicAnchorGroups([
      canonicalAr,
      canonicalEn,
      canonicalFr || '',
      live.wikiArTitle || '',
      live.wikiEnTitle || '',
      ...enAliases.slice(0, 3),
      ...arAliases.slice(0, 3),
    ]);

    return {
      originalQuery,
      entityKind: kind,
      entityKindLabelAr: ENTITY_KIND_LABELS_AR[kind],
      canonicalAr,
      canonicalEn,
      canonicalFr,
      arabicAliases: arAliases,
      englishAliases: enAliases,
      otherAliases: frAliases,
      contextAr: live.descAr || live.descEn || `كيان موثّق عبر Wikidata (${live.wikidataId || 'موسوعة حرة'}).`,
      keywords: uniqueStrings([live.descAr, live.descEn], 4),
      excludeTerms: [],
      commonsCategories: live.commonsCategory ? [live.commonsCategory] : [],
      wikiArTitle: live.wikiArTitle,
      wikiEnTitle: live.wikiEnTitle,
      wikiFrTitle: live.wikiFrTitle,
      wikidataId: live.wikidataId,
      searchQueriesAr: uniqueStrings([canonicalAr, isArabicScript(effectiveQuery) ? effectiveQuery : undefined], 4),
      searchQueriesEn: uniqueStrings([canonicalEn, ...enAliases.slice(0, 2)], 4),
      searchQueriesFr: frAliases.slice(0, 2),
      anchorTokenGroups: anchorGroups,
      isHistorical: Boolean(live.isHistorical),
      isIraqiOrArab: Boolean(live.isIraqiOrArab),
      resolutionSource: 'wikidata',
      resolutionConfidence: live.commonsCategory || (live.labelEn && live.labelAr) ? 'high' : 'medium',
    };
  }

  // Honest fallback — NEVER substitutes unrelated words like "library reading books architecture"!
  const isAr = isArabicScript(effectiveQuery);
  return {
    originalQuery,
    entityKind: 'theme',
    entityKindLabelAr: ENTITY_KIND_LABELS_AR.theme,
    canonicalAr: isAr ? effectiveQuery : effectiveQuery,
    canonicalEn: !isAr ? effectiveQuery : effectiveQuery,
    arabicAliases: isAr ? [effectiveQuery] : [],
    englishAliases: !isAr ? [effectiveQuery] : [],
    otherAliases: [],
    contextAr: 'لم يُعثر على كيان مطابق في القاموس أو Wikidata؛ يُجرى البحث بالنص الأصلي مباشرة مع فحص التطابق.',
    keywords: [],
    excludeTerms: [],
    commonsCategories: [],
    searchQueriesAr: isAr ? [effectiveQuery] : [],
    searchQueriesEn: !isAr ? [effectiveQuery] : [effectiveQuery],
    searchQueriesFr: [],
    anchorTokenGroups: buildDynamicAnchorGroups([effectiveQuery]),
    isHistorical: false,
    isIraqiOrArab: isAr,
    resolutionSource: 'fallback',
    resolutionConfidence: 'low',
  };
}

function getSourceReliabilityScore(provider: GlobalImageProviderId, isHistorical: boolean): number {
  const base: Record<GlobalImageProviderId, number> = {
    wikimedia: 96,
    wikipedia_ar: 92,
    wikipedia_en: 92,
    loc: 90,
    wellcome: 88,
    vam: 88,
    smithsonian: 88,
    cleveland: 86,
    artic: 84,
    europeana: 84,
    met: 84,
    rijksmuseum: 82,
    internet_archive: isHistorical ? 82 : 68,
    nasa: isHistorical ? 55 : 85,
    dpla: 80,
    openverse: 70,
    inaturalist: 68,
    flickr: 62,
    flickr_public: 50,
    google_cse: 65,
    bing: 65,
    pinterest: 42,
  };
  return base[provider] ?? 60;
}

function extractDistinctiveTokens(raw: string): string[] {
  const norm = normalizeArabicEntity(raw);
  return Array.from(
    new Set(
      norm
        .split(' ')
        .map((t) => (t.startsWith('ال') && t.length > 4 ? t.slice(2) : t))
        .filter((t) => t.length >= 3 && !GENERIC_WEAK_TOKENS.has(t))
    )
  );
}

/**
 * Verifies whether a candidate image genuinely belongs to the resolved entity.
 * Checks: title, caption/description, metadata/photographer, originalPageUrl,
 * matched Commons category, historical context, and negative disambiguation exclusions.
 */
export function verifyAndScoreCandidate(
  candidate: GlobalImageCandidate,
  entity: ResolvedSearchEntity
): GlobalImageCandidate {
  const titleNorm = normalizeArabicEntity(candidate.title || '');
  const descNorm = normalizeArabicEntity(`${candidate.caption || ''} ${candidate.alt || ''}`);
  const metaNorm = normalizeArabicEntity(
    `${candidate.photographer || ''} ${candidate.sourceName || ''} ${candidate.matchedCategory || ''}`
  );
  let decodedUrl = candidate.originalPageUrl || '';
  try {
    decodedUrl = decodeURIComponent(decodedUrl);
  } catch {
    // keep raw
  }
  const urlNorm = normalizeArabicEntity(decodedUrl);
  const fullHay = `${titleNorm} ${descNorm} ${metaNorm} ${urlNorm}`;
  const titleAndUrl = `${titleNorm} ${urlNorm}`;

  // 1) Negative disambiguation check (reject look-alike wrong people/places immediately)
  for (const neg of entity.excludeTerms) {
    const negNorm = normalizeArabicEntity(neg);
    if (negNorm && negNorm.length >= 4 && fullHay.includes(negNorm)) {
      return {
        ...candidate,
        identityStatus: 'rejected',
        identityConfidence: 0,
        matchScore: 0,
        rankScore: 0,
        entityMatchReason: `استُبعدت لمنع الخلط مع موضوع آخر (${neg})`,
        relevanceReason: `استُبعدت لمنع الخلط مع موضوع آخر (${neg})`,
      };
    }
  }

  // Special check for Al-Mutanabbi poet vs Al-Mutanabbi Street: demote pure street scenes when searching poet
  if (
    entity.canonicalEn === 'Al-Mutanabbi' &&
    /\b(street|شارع|bookshop|book market|bookseller|مكتبات)\b/i.test(titleAndUrl) &&
    !/\b(statue|تمثال|poet|شاعر|portrait|painting|bust|ضريح)\b/i.test(fullHay)
  ) {
    return {
      ...candidate,
      identityStatus: 'uncertain',
      identityConfidence: 32,
      matchScore: 30,
      rankScore: 28,
      entityMatchReason: 'صورة لشارع المتنبي وليست بورتريهاً أو تمثالاً للشاعر نفسه',
      relevanceReason: 'صورة مرتبطة بالشارع المسمّى على اسمه لا بالشاعر مباشرة',
    };
  }

  let confidence = 0;
  const reasons: string[] = [];

  // 2) Direct authoritative Wikimedia Commons Category match (strongest signal!)
  if (candidate.matchedCategory) {
    const catNorm = normalizeArabicEntity(candidate.matchedCategory);
    const matchesEntityCat = entity.commonsCategories.some(
      (c) => normalizeArabicEntity(c) === catNorm
    );
    if (matchesEntityCat) {
      confidence = Math.max(confidence, 92);
      reasons.push(`من تصنيف ويكيميديا الرسمي: ${candidate.matchedCategory}`);
    }
  }

  // 3) Exact Wikipedia article page match
  if (candidate.provider === 'wikipedia_ar' && entity.wikiArTitle) {
    if (titleNorm === normalizeArabicEntity(entity.wikiArTitle)) {
      confidence = Math.max(confidence, 94);
      reasons.push('صورة المقال العربي الرسمي للشخصية/الموضوع');
    }
  }
  if (candidate.provider === 'wikipedia_en' && entity.wikiEnTitle) {
    if (titleNorm === normalizeArabicEntity(entity.wikiEnTitle)) {
      confidence = Math.max(confidence, 94);
      reasons.push('صورة المقال الإنجليزي الرسمي للشخصية/الموضوع');
    }
  }

  // 4) Strong Anchor Phrase matching (full canonical name / transliteration / alias)
  let strongTitleHit = false;
  let strongBodyHit = false;
  let directTitleMatchBonus = 0;
  for (const group of entity.anchorTokenGroups) {
    for (const phrase of group) {
      const pNorm = normalizeArabicEntity(phrase);
      if (!pNorm || pNorm.length < 4) continue;
      if (titleNorm.includes(pNorm)) {
        strongTitleHit = true;
        directTitleMatchBonus = 12;
        confidence = Math.max(confidence, pNorm.length >= 10 ? 94 : 86);
        reasons.push(`تطابق مباشر مع الاسم المعتمد في العنوان`);
        break;
      }
      if (urlNorm.includes(pNorm)) {
        strongTitleHit = true;
        confidence = Math.max(confidence, pNorm.length >= 10 ? 90 : 82);
        reasons.push(`تطابق مباشر مع الاسم المعتمد في رابط المصدر`);
        break;
      }
      if (descNorm.includes(pNorm) || metaNorm.includes(pNorm)) {
        strongBodyHit = true;
        confidence = Math.max(confidence, pNorm.length >= 10 ? 78 : 70);
        reasons.push(`ذكر الاسم المعتمد في الوصف والبيانات الوصفية`);
      }
    }
    if (strongTitleHit) break;
  }

  // 5) Distinctive multi-token verification (surname + given name / historical context)
  const distinctiveTokens = extractDistinctiveTokens(
    [
      entity.canonicalAr,
      entity.canonicalEn,
      entity.canonicalFr || '',
      ...entity.arabicAliases.slice(0, 3),
      ...entity.englishAliases.slice(0, 3),
    ].join(' ')
  );
  const matchedDistinctive = distinctiveTokens.filter((t) => fullHay.includes(t));
  if (!strongTitleHit && !strongBodyHit && distinctiveTokens.length > 0) {
    const ratio = matchedDistinctive.length / Math.min(distinctiveTokens.length, 3);
    if (ratio >= 1 && matchedDistinctive.length >= 2) {
      confidence = Math.max(confidence, 76);
      reasons.push(`تطابق الأسماء المميّزة: ${matchedDistinctive.slice(0, 3).join('، ')}`);
    } else if (distinctiveTokens.length === 1 && matchedDistinctive.length === 1) {
      confidence = Math.max(confidence, 72);
      reasons.push(`تطابق المعرّف الفريد: ${matchedDistinctive[0]}`);
    } else if (matchedDistinctive.length >= 1) {
      // Single weak/partial token hit -> uncertain, NOT verified!
      confidence = Math.max(confidence, entity.entityKind === 'person' ? 30 : 42);
      reasons.push(`تطابق جزئي غير مؤكد الهوية (${matchedDistinctive[0]})`);
    }
  }

  // 6) Historical/geographic context reinforcement
  if (entity.isHistorical && /\b(18\d\d|19\d\d|1958|196\d|193\d|192\d|194\d|archive|historic|vintage|manuscript|تاريخ|ارشيفي|مخطوط)\b/i.test(fullHay)) {
    if (confidence >= 60) confidence = Math.min(100, confidence + 6);
  }
  if (entity.isIraqiOrArab && /\b(iraq|baghdad|basra|mosul|mesopotamia|arab|عراق|بغداد|بصره|موصل|عربي)\b/i.test(fullHay)) {
    if (confidence >= 55) confidence = Math.min(100, confidence + 5);
  }

  // 7) Fallback mode (when entity itself wasn't resolved) uses milder word matching
  if (entity.resolutionSource === 'fallback') {
    const queryWords = normalizeArabicEntity(entity.originalQuery)
      .split(' ')
      .filter((w) => w.length >= 3);
    const hits = queryWords.filter((w) => fullHay.includes(w));
    const ratio = queryWords.length > 0 ? hits.length / queryWords.length : 0;
    confidence = Math.round(ratio * 75);
    if (hits.length > 0) reasons.push(`تطابق نصي مع: ${hits.slice(0, 3).join('، ')}`);
  }

  // Classify identity status strictly
  let identityStatus: GlobalImageCandidate['identityStatus'];
  if (entity.resolutionSource === 'fallback') {
    identityStatus = confidence >= 55 ? 'likely' : confidence >= 28 ? 'uncertain' : 'rejected';
  } else if (confidence >= 78) {
    identityStatus = 'verified';
  } else if (confidence >= 58) {
    identityStatus = 'likely';
  } else if (confidence >= 28) {
    identityStatus = 'uncertain';
  } else {
    identityStatus = 'rejected';
  }

  const reliability = getSourceReliabilityScore(candidate.provider, entity.isHistorical);
  const rightsBonus =
    candidate.rightsCategory === 'reusable_open'
      ? 100
      : candidate.rightsCategory === 'external_licensed'
      ? 78
      : 45;

  // Entity-first composite rank score (identity + direct title match dominate!)
  const rankScore = Math.round(
    confidence * 0.52 +
      directTitleMatchBonus +
      reliability * 0.14 +
      (candidate.qualityScore || 50) * 0.12 +
      rightsBonus * 0.08 +
      (entity.isHistorical && candidate.imageType === 'historical' ? 6 : 0)
  );

  const matchScore = Math.max(0, Math.min(100, confidence));
  const entityMatchReason =
    reasons[0] ||
    (identityStatus === 'rejected'
      ? 'لا ترتبط البيانات الوصفية أو المصدر بالهوية المطلوبة'
      : 'صلة غير مؤكدة بالهوية المطلوبة');

  return {
    ...candidate,
    matchScore,
    identityStatus,
    identityConfidence: matchScore,
    entityMatchReason,
    relevanceReason: entityMatchReason,
    sourceReliabilityScore: reliability,
    rankScore: Math.max(0, Math.min(100, rankScore)),
  };
}
