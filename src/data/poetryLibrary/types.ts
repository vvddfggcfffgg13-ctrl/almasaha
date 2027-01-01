import type { RawPoetrySpecialty } from '../../lib/poetryConfig';

/**
 * بذرة قصيدة حقيقية للمكتبة الشعرية الكبرى (kind: 'poem').
 * مستقلّة تماماً عن EditorialDraftSeed المخصّص للمقالات والقراءات التحريرية.
 */
export interface PoemLibrarySeed {
  /** معرّف رابط فريد بصيغة almasaha-pl01-NNN-... */
  slug: string;
  /** عنوان القصيدة الأصلي */
  title: string;
  /** اسم الشاعر الكامل */
  poet_name: string;
  /** سنوات حياة الشاعر إن كانت موثّقة */
  poet_years: string;
  /** البلد أو البيئة الأدبية */
  country_or_tradition: string;
  /** القسم الفعلي الموجود في قاعدة البيانات: 'poetry' أو 'iraqi-popular-poetry' */
  category_slug: 'poetry' | 'iraqi-popular-poetry';
  /** نوع الشعر المتوافق مع poetryConfig.ts */
  poetry_type: string;
  /** الاختصاص التحريري (يُطبَّع عند العرض والاستيراد إلى الفئتين الرئيسيتين) */
  specialty: RawPoetrySpecialty;
  /** البحر العروضي (للشعر العمودي فقط إن تحقّق) */
  meter?: string;
  /** القافية أو الروي إن كانا ثابتَين */
  rhyme?: string;
  rawi?: string;
  /** الغرض أو الموضوع الشعري */
  theme: string;
  /** اسم الديوان أو المصدر المرجعي */
  diwan_or_source: string;
  /** سنة النشر أو العصر الأدبي */
  year: string;
  /** حالة حقوق النشر بصورة صريحة وموثّقة */
  copyright_status: string;
  /** مصادر مرجعية للتحقق */
  sources: Array<{ name: string; title: string; url?: string }>;
  /** نبذة موجزة جداً عن القصيدة أو الشاعر (لا تُعدّ مقالاً نقدياً) */
  poet_note: string;
  /** مقتطف افتتاحي قصير للبطاقة (سطر أو بيت) */
  excerpt: string;
  /** النص الشعري الكامل والأصلي باستخدام ||| بين الصدر والعجز عند اللزوم */
  body_text: string;
  /** مسار الغلاف الخاص بالقصيدة */
  cover_image_url: string;
  /** وصف الغلاف وحالته التوثيقية */
  cover_caption: string;
  /** نمط الرسم البصري للغلاف */
  cover_motif: 'river' | 'desert' | 'arch' | 'palm' | 'lantern' | 'quill' | 'horizon' | 'sea' | 'scroll' | 'mountain';
  /** لوحة ألوان الغلاف */
  cover_palette: number;
  seo_title: string;
  seo_description: string;
}
