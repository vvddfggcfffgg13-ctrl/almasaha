/**
 * Shared configuration types, Arabic Google Fonts registry, and professional
 * editorial broadsheet templates for ALMASAHA COVER STUDIO.
 */

export type CoverStudioTemplateId =
  | 'broadsheet_right'
  | 'split_framed'
  | 'cinematic_bottom'
  | 'breaking_bold'
  | 'minimal_paper';

export type CoverTextAlign = 'right' | 'center' | 'left';
export type CoverTextPosition = 'top' | 'middle' | 'bottom';

export interface CoverFontOption {
  id: string;
  label: string;
  cssFamily: string;
  note: string;
}

export const COVER_ARABIC_FONTS: readonly CoverFontOption[] = [
  { id: 'ibm-plex', label: 'IBM Plex Sans Arabic', cssFamily: '"IBM Plex Sans Arabic"', note: 'صحفي حديث ومتوازن (افتراضي)' },
  { id: 'cairo', label: 'Cairo', cssFamily: '"Cairo"', note: 'عناوين إخبارية قوية وواضحة' },
  { id: 'tajawal', label: 'Tajawal', cssFamily: '"Tajawal"', note: 'نظيف وسريع القراءة' },
  { id: 'noto-sans', label: 'Noto Sans Arabic', cssFamily: '"Noto Sans Arabic"', note: 'رسمي قياسي شامل' },
  { id: 'alexandria', label: 'Alexandria', cssFamily: '"Alexandria"', note: 'عصري جريء للأغلفة' },
  { id: 'amiri', label: 'Amiri', cssFamily: '"Amiri"', note: 'أدبي وكلاسيكي فخم' },
  { id: 'readex-pro', label: 'Readex Pro', cssFamily: '"Readex Pro"', note: 'هندسي مريح للشاشات' },
  { id: 'almarai', label: 'Almarai', cssFamily: '"Almarai"', note: 'مباشر وواضح للموبايل' },
  { id: 'changa', label: 'Changa', cssFamily: '"Changa"', note: 'مكثّف للعناوين العاجلة' },
  { id: 'noto-naskh', label: 'Noto Naskh Arabic', cssFamily: '"Noto Naskh Arabic"', note: 'نسخ تحريري رصين' },
];

export interface NewsCoverDesignSettings {
  templateId: CoverStudioTemplateId;
  headline: string;
  subtitle: string;
  categoryLabel: string;
  sourceLabel: string;
  dateLabel: string;
  isBreaking: boolean;
  imageUrl: string;
  imageIsIllustrative: boolean;
  headlineFont: string;
  secondaryFont: string;
  customFontName: string;
  headlineSize: number; // 32..72
  headlineWeight: 400 | 500 | 600 | 700 | 800;
  textColor: string;
  accentColor: string;
  bgColorStart: string;
  bgColorEnd: string;
  overlayOpacity: number; // 0..0.95
  textShadow: boolean;
  textAlign: CoverTextAlign;
  textPosition: CoverTextPosition;
  lineSpacing: number; // 1.15..1.75
  showFrame: boolean;
  showBrandMark: boolean;
}

export interface SavedCoverTemplate {
  id: string;
  name: string;
  settings: Omit<NewsCoverDesignSettings, 'headline' | 'subtitle' | 'imageUrl' | 'dateLabel'>;
  createdAt: string;
}

export const COVER_TEMPLATE_PRESETS: Array<{
  id: CoverStudioTemplateId;
  label: string;
  description: string;
  defaults: Partial<NewsCoverDesignSettings>;
}> = [
  {
    id: 'broadsheet_right',
    label: 'الغلاف التحريري الكلاسيكي',
    description: 'صورة خلفية كاملة مع تدرّج داكن من اليمين وإطار رفيع.',
    defaults: {
      templateId: 'broadsheet_right',
      bgColorStart: '#121824',
      bgColorEnd: '#1f2b3f',
      accentColor: '#c59b57',
      textColor: '#f8f5ef',
      overlayOpacity: 0.78,
      textAlign: 'right',
      textPosition: 'middle',
      showFrame: true,
      headlineSize: 54,
      headlineWeight: 700,
    },
  },
  {
    id: 'split_framed',
    label: 'إطار منقسم (صورة يسار / نص يمين)',
    description: 'نافذة فوتوغرافية مؤطّرة على اليسار وعنوان واضح على اليمين.',
    defaults: {
      templateId: 'split_framed',
      bgColorStart: '#112228',
      bgColorEnd: '#1c3940',
      accentColor: '#d4af6e',
      textColor: '#f5f8f7',
      overlayOpacity: 0.85,
      textAlign: 'right',
      textPosition: 'middle',
      showFrame: true,
      headlineSize: 46,
      headlineWeight: 700,
    },
  },
  {
    id: 'cinematic_bottom',
    label: 'سينمائي سفلي',
    description: 'إبراز أكبر للصورة في الأعلى مع عنوان عريض في الأسفل.',
    defaults: {
      templateId: 'cinematic_bottom',
      bgColorStart: '#0d1016',
      bgColorEnd: '#1b2230',
      accentColor: '#e2b96f',
      textColor: '#ffffff',
      overlayOpacity: 0.82,
      textAlign: 'right',
      textPosition: 'bottom',
      showFrame: false,
      headlineSize: 48,
      headlineWeight: 800,
    },
  },
  {
    id: 'breaking_bold',
    label: 'عاجل — عالي التباين',
    description: 'مناسب للأخبار العاجلة والعناوين السريعة عالية الانتباه.',
    defaults: {
      templateId: 'breaking_bold',
      bgColorStart: '#2b0d12',
      bgColorEnd: '#12151c',
      accentColor: '#ef4444',
      textColor: '#ffffff',
      overlayOpacity: 0.8,
      textAlign: 'right',
      textPosition: 'bottom',
      showFrame: false,
      headlineSize: 52,
      headlineWeight: 800,
      isBreaking: true,
    },
  },
  {
    id: 'minimal_paper',
    label: 'ورقي هادئ (عاجي)',
    description: 'تصميم صحفي فاتح أنيق مستوحى من المجلات المطبوعة.',
    defaults: {
      templateId: 'minimal_paper',
      bgColorStart: '#f6f1e7',
      bgColorEnd: '#e8dfd0',
      accentColor: '#9c6e2c',
      textColor: '#1a1f29',
      overlayOpacity: 0.25,
      textAlign: 'right',
      textPosition: 'middle',
      showFrame: true,
      headlineSize: 48,
      headlineWeight: 700,
      textShadow: false,
    },
  },
];

export function createDefaultCoverSettings(): NewsCoverDesignSettings {
  return {
    templateId: 'broadsheet_right',
    headline: 'عنوان الخبر الرئيسي يظهر هنا بتنسيق صحفي عربي متوازن',
    subtitle: 'ملخص موجز للخبر يوضح أهم التفاصيل والوقائع الموثّقة.',
    categoryLabel: 'العراق',
    sourceLabel: 'أخبار المساحة',
    dateLabel: '',
    isBreaking: false,
    imageUrl: '',
    imageIsIllustrative: false,
    headlineFont: 'cairo',
    secondaryFont: 'ibm-plex',
    customFontName: '',
    headlineSize: 54,
    headlineWeight: 700,
    textColor: '#f8f5ef',
    accentColor: '#c59b57',
    bgColorStart: '#121824',
    bgColorEnd: '#1f2b3f',
    overlayOpacity: 0.78,
    textShadow: true,
    textAlign: 'right',
    textPosition: 'middle',
    lineSpacing: 1.38,
    showFrame: true,
    showBrandMark: true,
  };
}

export function resolveCoverFontFamily(fontId: string, customFontName?: string): string {
  if (fontId === 'custom' && customFontName?.trim()) {
    const safe = customFontName.replace(/["'<>]/g, '').trim();
    return `"${safe}", "IBM Plex Sans Arabic", sans-serif`;
  }
  const found = COVER_ARABIC_FONTS.find((f) => f.id === fontId);
  return found ? `${found.cssFamily}, "IBM Plex Sans Arabic", sans-serif` : '"IBM Plex Sans Arabic", sans-serif';
}
