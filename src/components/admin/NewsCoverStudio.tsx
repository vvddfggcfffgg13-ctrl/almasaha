import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  COVER_ARABIC_FONTS,
  COVER_TEMPLATE_PRESETS,
  createDefaultCoverSettings,
  resolveCoverFontFamily,
  type CoverStudioTemplateId,
  type NewsCoverDesignSettings,
  type SavedCoverTemplate,
} from '../../lib/newsCoverConfig';
import { formatIraqDisplay, getNewsCategoryLabel, type NewsItem } from '../../lib/newsTypes';
import {
  deleteCoverTemplate,
  fetchCoverTemplates,
  performNewsItemAction,
  revertPreviousNewsCover,
  saveCoverTemplate,
  saveRestoredNewsCover,
  scanOldNewsCovers,
  searchNewsMedia,
  type NewsMediaCandidate,
  type ScannedOldCoverItem,
} from '../../services/newsService';
import { generateAiImages, searchGlobalImages } from '../../services/mediaStudioService';
import type { PinterestSearchHandoff } from '../../lib/mediaStudioTypes';

const COVER_W = 1200;
const COVER_H = 675;
const LS_TEMPLATES_KEY = 'almasaha_news_cover_templates_v1';

function wrapArabic(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length >= maxLines - 1) {
        let rest = words.slice(i).join(' ');
        while (rest.length > 4 && ctx.measureText(rest).width > maxWidth) {
          rest = `${rest.slice(0, -2).trim()}…`;
        }
        lines.push(rest);
        return lines;
      }
      current = words[i];
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function loadImgCors(url: string): Promise<HTMLImageElement | null> {
  if (!url.trim()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 7000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawCropped(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const norm = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(norm.slice(0, 2), 16) || 18;
  const g = parseInt(norm.slice(2, 4), 16) || 24;
  const b = parseInt(norm.slice(4, 6), 16) || 36;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

interface NewsCoverStudioProps {
  items: NewsItem[];
  initialItem?: NewsItem | null;
  onCoverSaved?: () => void;
}

export const NewsCoverStudio: React.FC<NewsCoverStudioProps> = ({
  items,
  initialItem,
  onCoverSaved,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [settings, setSettings] = useState<NewsCoverDesignSettings>(() => {
    const def = createDefaultCoverSettings();
    if (initialItem) {
      return {
        ...def,
        headline: initialItem.title,
        subtitle: initialItem.summary,
        categoryLabel: getNewsCategoryLabel(initialItem.category),
        sourceLabel: initialItem.sourceName || 'أخبار المساحة',
        dateLabel: formatIraqDisplay(initialItem.publishedAtIraq || initialItem.publishedAt),
        isBreaking: Boolean(initialItem.isBreaking),
        imageUrl: initialItem.imageUrl || '',
        imageIsIllustrative: Boolean(initialItem.imageIsIllustrative),
      };
    }
    return def;
  });

  const [selectedItemId, setSelectedItemId] = useState<string>(initialItem?.id ?? '');
  const [bgWarning, setBgWarning] = useState<string | null>(null);
  const [mediaQuery, setMediaQuery] = useState<string>('');
  const [mediaResults, setMediaResults] = useState<NewsMediaCandidate[]>([]);
  const [mediaSearching, setMediaSearching] = useState(false);
  const [globalSearching, setGlobalSearching] = useState(false);
  const [pinterestHandoff, setPinterestHandoff] = useState<PinterestSearchHandoff | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [providerNotes, setProviderNotes] = useState<string[]>([]);
  const [generatingBg, setGeneratingBg] = useState(false);
  const [removingCover, setRemovingCover] = useState(false);

  const [savedTemplates, setSavedTemplates] = useState<SavedCoverTemplate[]>([]);
  const [templateName, setTemplateName] = useState('');
  const [templatesSource, setTemplatesSource] = useState<'server' | 'local'>('server');

  const [attaching, setAttaching] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Old covers restoration tool state
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [scanningCovers, setScanningCovers] = useState(false);
  const [scannedCovers, setScannedCovers] = useState<ScannedOldCoverItem[]>([]);
  const [scanSummary, setScanSummary] = useState<{ total: number; affected: number } | null>(null);
  const [restorePreviews, setRestorePreviews] = useState<Record<string, string>>({});
  const [restoreBusyId, setRestoreBusyId] = useState<string | null>(null);
  const [restoreStatusMap, setRestoreStatusMap] = useState<Record<string, { ok: boolean; msg: string }>>({});

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 3500);
  };

  const ensureArabicFontsLoaded = async (headlineFam: string, secondaryFam: string, sampleText: string, weight: string, sizePx: number) => {
    if (typeof document === 'undefined' || !document.fonts) return;
    try {
      const sample = (sampleText || 'المساحة أخبار عربية').slice(0, 40);
      await Promise.allSettled([
        document.fonts.load(`${weight} ${sizePx}px ${headlineFam}`, sample),
        document.fonts.load(`700 22px ${secondaryFam}`, 'المساحة'),
        document.fonts.load(`500 18px ${secondaryFam}`, 'أخبار المساحة'),
      ]);
      await document.fonts.ready;
    } catch {
      // Fallback system Arabic font remains active
    }
  };

  const hasVisibleHeadlinePixels = (canvas: HTMLCanvasElement, textRight: number, textWidth: number, startY: number, bandHeight: number): boolean => {
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) return true;
      const sx = Math.max(0, Math.floor(textRight - textWidth));
      const sy = Math.max(0, Math.floor(startY - 60));
      const sw = Math.min(canvas.width - sx, Math.max(40, Math.floor(textWidth)));
      const sh = Math.min(canvas.height - sy, Math.max(60, Math.floor(bandHeight + 70)));
      const data = ctx.getImageData(sx, sy, sw, sh).data;
      let minL = 255;
      let maxL = 0;
      for (let i = 0; i < data.length; i += 40) {
        const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
        if (lum < minL) minL = lum;
        if (lum > maxL) maxL = lum;
        if (maxL - minL >= 36) return true;
      }
      return maxL - minL >= 28;
    } catch {
      // CORS-tainted canvas falls back gracefully
      return true;
    }
  };

  const bakeRestoredCoverDataUrl = async (target: ScannedOldCoverItem): Promise<string> => {
    const off = document.createElement('canvas');
    off.width = COVER_W;
    off.height = COVER_H;
    const ctx = off.getContext('2d');
    if (!ctx) throw new Error('تعذّر تهيئة محرّك رسم الأغلفة.');

    const headlineFamily = resolveCoverFontFamily(settings.headlineFont || 'cairo');
    const secondaryFamily = resolveCoverFontFamily('cairo');
    const headline = (target.title || '').trim() || 'خبر من أخبار المساحة';
    await ensureArabicFontsLoaded(headlineFamily, secondaryFamily, headline, '800', 54);

    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, COVER_W, COVER_H);
    bgGrad.addColorStop(0, '#111827');
    bgGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, COVER_W, COVER_H);

    // Optional background photo if CORS-safe
    if (target.imageUrl && /^https?:\/\//i.test(target.imageUrl)) {
      const bgImg = await loadImgCors(target.imageUrl);
      if (bgImg) {
        const scale = Math.max(COVER_W / bgImg.width, COVER_H / bgImg.height);
        const w = bgImg.width * scale;
        const h = bgImg.height * scale;
        ctx.drawImage(bgImg, (COVER_W - w) / 2, (COVER_H - h) / 2, w, h);
        const scrim = ctx.createLinearGradient(0, 0, COVER_W, COVER_H);
        scrim.addColorStop(0, 'rgba(11,15,25,0.45)');
        scrim.addColorStop(0.55, 'rgba(11,15,25,0.78)');
        scrim.addColorStop(1, 'rgba(11,15,25,0.94)');
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, COVER_W, COVER_H);
      }
    }

    // Editorial frame
    ctx.strokeStyle = 'rgba(197,155,87,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, COVER_W - 64, COVER_H - 64);

    // RTL Arabic rendering
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';

    // Category badge & brand
    ctx.fillStyle = '#c59b57';
    ctx.font = `700 22px ${secondaryFamily}`;
    ctx.fillText(getNewsCategoryLabel(target.category), COVER_W - 76, 108);

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(248,245,239,0.85)';
    ctx.font = `700 18px Arial, sans-serif`;
    ctx.fillText('ALMASAHA NEWS', 76, 108);

    // Headline wrapped cleanly inside right text zone
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c59b57';
    ctx.fillRect(COVER_W - 152, 224, 76, 4);

    const hSize = headline.length > 90 ? 44 : headline.length > 60 ? 50 : 56;
    ctx.font = `800 ${hSize}px ${headlineFamily}`;
    const lines = wrapArabic(ctx, headline, COVER_W - 160, 4);
    ctx.fillStyle = '#f8f5ef';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    let y = 296;
    for (const line of lines) {
      ctx.fillText(line, COVER_W - 76, y);
      y += Math.round(hSize * 1.38);
    }
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;

    // Footer bar
    ctx.fillStyle = 'rgba(248,245,239,0.72)';
    ctx.font = `500 19px ${secondaryFamily}`;
    ctx.fillText('مجلة المساحة · أخبار مستعادة بنص عربي مدمج', COVER_W - 76, COVER_H - 64);

    if (!hasVisibleHeadlinePixels(off, COVER_W - 76, COVER_W - 160, 296, lines.length * hSize * 1.4)) {
      throw new Error('لم تظهر بكسلات العنوان العربي بوضوح في الصورة — تم إلغاء التوليد لحماية الغلاف الأصلي.');
    }

    return off.toDataURL('image/jpeg', 0.86);
  };

  const handleScanOldCovers = async () => {
    setRestoreOpen(true);
    setScanningCovers(true);
    try {
      const res = await scanOldNewsCovers();
      setScannedCovers(res.items || []);
      setScanSummary({ total: res.totalScanned, affected: res.affectedCount });
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذّر فحص الأغلفة القديمة.');
    } finally {
      setScanningCovers(false);
    }
  };

  const handleGenerateRestorePreview = async (item: ScannedOldCoverItem) => {
    setRestoreBusyId(item.id);
    try {
      const previewUrl = await bakeRestoredCoverDataUrl(item);
      setRestorePreviews((prev) => ({ ...prev, [item.id]: previewUrl }));
    } catch (err) {
      setRestoreStatusMap((prev) => ({
        ...prev,
        [item.id]: { ok: false, msg: err instanceof Error ? err.message : 'تعذّر توليد المعاينة.' },
      }));
    } finally {
      setRestoreBusyId(null);
    }
  };

  const handleApproveRestoreCover = async (item: ScannedOldCoverItem) => {
    const preview = restorePreviews[item.id];
    if (!preview) return;
    setRestoreBusyId(item.id);
    try {
      const res = await saveRestoredNewsCover(item.id, preview);
      if (!res.ok) throw new Error(res.error || 'تعذّر حفظ الغلاف المستعاد.');
      setRestoreStatusMap((prev) => ({
        ...prev,
        [item.id]: { ok: true, msg: 'تم حفظ الغلاف العربي الجديد مع الاحتفاظ بالنسخة السابقة.' },
      }));
      setScannedCovers((prev) =>
        prev.map((x) =>
          x.id === item.id ? { ...x, previousCoverUrl: x.coverUrl, coverUrl: preview, coverRestoredAt: new Date().toISOString() } : x
        )
      );
      onCoverSaved?.();
    } catch (err) {
      setRestoreStatusMap((prev) => ({
        ...prev,
        [item.id]: { ok: false, msg: err instanceof Error ? err.message : 'تعذّر الحفظ.' },
      }));
    } finally {
      setRestoreBusyId(null);
    }
  };

  const handleRevertOldCover = async (itemId: string) => {
    setRestoreBusyId(itemId);
    try {
      const res = await revertPreviousNewsCover(itemId);
      if (!res.ok) throw new Error(res.error || 'تعذّر التراجع.');
      setRestoreStatusMap((prev) => ({
        ...prev,
        [itemId]: { ok: true, msg: 'تمت استعادة النسخة الاحتياطية السابقة للغلاف.' },
      }));
      onCoverSaved?.();
    } catch (err) {
      setRestoreStatusMap((prev) => ({
        ...prev,
        [itemId]: { ok: false, msg: err instanceof Error ? err.message : 'تعذّر التراجع.' },
      }));
    } finally {
      setRestoreBusyId(null);
    }
  };

  useEffect(() => {
    if (!initialItem) return;
    setSelectedItemId(initialItem.id);
    setSettings((prev) => ({
      ...prev,
      headline: initialItem.title,
      subtitle: initialItem.summary,
      categoryLabel: getNewsCategoryLabel(initialItem.category),
      sourceLabel: initialItem.sourceName || 'أخبار المساحة',
      dateLabel: formatIraqDisplay(initialItem.publishedAtIraq || initialItem.publishedAt),
      isBreaking: Boolean(initialItem.isBreaking),
      imageUrl: initialItem.imageUrl || '',
      imageIsIllustrative: Boolean(initialItem.imageIsIllustrative),
    }));
  }, [initialItem]);

  useEffect(() => {
    let active = true;
    fetchCoverTemplates()
      .then((list) => {
        if (!active) return;
        setSavedTemplates(list);
        setTemplatesSource('server');
      })
      .catch(() => {
        if (!active) return;
        try {
          const raw = localStorage.getItem(LS_TEMPLATES_KEY);
          if (raw) setSavedTemplates(JSON.parse(raw) as SavedCoverTemplate[]);
        } catch {
          // ignore
        }
        setTemplatesSource('local');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLoadItem = (itemId: string) => {
    setSelectedItemId(itemId);
    const found = items.find((i) => i.id === itemId);
    if (!found) return;
    setSettings((prev) => ({
      ...prev,
      headline: found.title,
      subtitle: found.summary,
      categoryLabel: getNewsCategoryLabel(found.category),
      sourceLabel: found.sourceName || 'أخبار المساحة',
      dateLabel: formatIraqDisplay(found.publishedAtIraq || found.publishedAt),
      isBreaking: Boolean(found.isBreaking),
      imageUrl: found.imageUrl || '',
      imageIsIllustrative: Boolean(found.imageIsIllustrative),
    }));
    setMediaQuery(found.title.split(/\s+/).slice(0, 5).join(' '));
  };

  const applyTemplatePreset = (templateId: CoverStudioTemplateId) => {
    const preset = COVER_TEMPLATE_PRESETS.find((p) => p.id === templateId);
    if (!preset) return;
    setSettings((prev) => ({
      ...prev,
      ...preset.defaults,
      templateId,
    }));
  };

  const renderCanvas = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const preloadHeadlineFam = resolveCoverFontFamily(settings.headlineFont);
    const preloadSecondaryFam = resolveCoverFontFamily('cairo');
    await ensureArabicFontsLoaded(
      preloadHeadlineFam,
      preloadSecondaryFam,
      settings.headline || settings.categoryLabel,
      String(settings.headlineWeight || 800),
      Math.max(32, Math.min(84, settings.headlineSize || 54))
    );

    canvas.width = COVER_W;
    canvas.height = COVER_H;

    // 1. Base gradient background
    const baseGrad = ctx.createLinearGradient(0, 0, COVER_W, COVER_H);
    baseGrad.addColorStop(0, settings.bgColorStart);
    baseGrad.addColorStop(1, settings.bgColorEnd);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, COVER_W, COVER_H);

    // 2. Load optional background image
    let loadedImg: HTMLImageElement | null = null;
    if (settings.imageUrl.trim()) {
      loadedImg = await loadImgCors(settings.imageUrl);
      if (!loadedImg) {
        setBgWarning('تعذّر تحميل هذه الصورة داخل اللوحة بسبب قيود المصدر (CORS). يمكنك رفعها محلياً أو اختيار صورة من البحث أدناه.');
      } else {
        setBgWarning(null);
      }
    } else {
      setBgWarning(null);
    }

    const isSplit = settings.templateId === 'split_framed';
    const isLight = settings.templateId === 'minimal_paper';

    if (loadedImg) {
      if (isSplit) {
        ctx.save();
        const imgX = 48;
        const imgY = 54;
        const imgW = 500;
        const imgH = COVER_H - 108;
        ctx.beginPath();
        ctx.roundRect(imgX, imgY, imgW, imgH, 10);
        ctx.clip();
        drawCropped(ctx, loadedImg, imgX, imgY, imgW, imgH);
        ctx.restore();
        if (settings.showFrame) {
          ctx.strokeStyle = hexToRgba(settings.accentColor, 0.7);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(imgX, imgY, imgW, imgH, 10);
          ctx.stroke();
        }
      } else {
        drawCropped(ctx, loadedImg, 0, 0, COVER_W, COVER_H);
        // Directional overlay for crisp Arabic legibility
        if (settings.templateId === 'cinematic_bottom' || settings.templateId === 'breaking_bold') {
          const ov = ctx.createLinearGradient(0, 0, 0, COVER_H);
          ov.addColorStop(0, hexToRgba(settings.bgColorStart, Math.max(0.08, settings.overlayOpacity * 0.25)));
          ov.addColorStop(0.45, hexToRgba(settings.bgColorStart, settings.overlayOpacity * 0.55));
          ov.addColorStop(1, hexToRgba(settings.bgColorEnd, Math.min(0.96, settings.overlayOpacity + 0.14)));
          ctx.fillStyle = ov;
          ctx.fillRect(0, 0, COVER_W, COVER_H);
        } else {
          const ov = ctx.createLinearGradient(COVER_W, 0, 0, 0);
          ov.addColorStop(0, hexToRgba(settings.bgColorStart, Math.min(0.96, settings.overlayOpacity + 0.1)));
          ov.addColorStop(0.58, hexToRgba(settings.bgColorStart, settings.overlayOpacity * 0.78));
          ov.addColorStop(1, hexToRgba(settings.bgColorEnd, Math.max(0.12, settings.overlayOpacity * 0.3)));
          ctx.fillStyle = ov;
          ctx.fillRect(0, 0, COVER_W, COVER_H);
        }
      }
    }

    // Subtle editorial outer frame
    if (settings.showFrame) {
      ctx.strokeStyle = hexToRgba(settings.accentColor, isLight ? 0.55 : 0.45);
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 24, COVER_W - 48, COVER_H - 48);
    }

    // Accent bar on right edge for breaking_bold
    if (settings.templateId === 'breaking_bold') {
      ctx.fillStyle = settings.accentColor;
      ctx.fillRect(COVER_W - 14, 0, 14, COVER_H);
    }

    // 3. Configure RTL text geometry
    const headlineFamily = resolveCoverFontFamily(settings.headlineFont, settings.customFontName);
    const secondaryFamily = resolveCoverFontFamily(settings.secondaryFont, settings.customFontName);
    ctx.direction = 'rtl';

    const padRight = 68;
    const textZoneLeft = isSplit ? 592 : 72;
    const textZoneRight = COVER_W - padRight;
    const textMaxWidth = Math.max(360, textZoneRight - textZoneLeft);

    const anchorX =
      settings.textAlign === 'center'
        ? (textZoneLeft + textZoneRight) / 2
        : settings.textAlign === 'left'
        ? textZoneLeft
        : textZoneRight;
    ctx.textAlign = settings.textAlign;

    // 4. Top metadata bar (Brand mark + category + breaking indicator)
    if (settings.showBrandMark) {
      ctx.font = `700 22px ${secondaryFamily}`;
      ctx.fillStyle = settings.accentColor;
      ctx.textAlign = 'right';
      ctx.fillText('أخبار المساحة | ALMASAHA NEWS', textZoneRight, 68);
    }

    // Breaking & category labels
    let metaX = textZoneRight;
    const metaY = 122;
    ctx.textAlign = 'right';

    if (settings.isBreaking) {
      ctx.font = `800 20px ${secondaryFamily}`;
      const label = 'عاجل';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.roundRect(metaX - tw - 28, metaY - 24, tw + 28, 34, 4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, metaX - 14, metaY);
      metaX -= tw + 42;
    }

    if (settings.categoryLabel.trim()) {
      ctx.font = `700 20px ${secondaryFamily}`;
      const label = settings.categoryLabel.trim();
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = hexToRgba(settings.accentColor, isLight ? 0.16 : 0.24);
      ctx.beginPath();
      ctx.roundRect(metaX - tw - 28, metaY - 24, tw + 28, 34, 4);
      ctx.fill();
      ctx.fillStyle = isLight ? '#5a3d10' : settings.accentColor;
      ctx.fillText(label, metaX - 14, metaY);
    }

    // 5. Measure headline + subtitle blocks
    ctx.textAlign = settings.textAlign;
    const hSize = Math.max(32, Math.min(72, settings.headlineSize));
    ctx.font = `${settings.headlineWeight} ${hSize}px ${headlineFamily}`;
    const hLines = wrapArabic(ctx, settings.headline || 'عنوان الخبر', textMaxWidth, 4);
    const hLineHeight = Math.round(hSize * settings.lineSpacing);

    const subSize = Math.round(Math.max(20, Math.min(28, hSize * 0.44)));
    ctx.font = `500 ${subSize}px ${secondaryFamily}`;
    const sLines = settings.subtitle.trim()
      ? wrapArabic(ctx, settings.subtitle.trim(), textMaxWidth, 2)
      : [];
    const sLineHeight = Math.round(subSize * 1.48);

    const totalTextHeight =
      hLines.length * hLineHeight + (sLines.length > 0 ? 18 + sLines.length * sLineHeight : 0);

    let startY: number;
    if (settings.textPosition === 'top') {
      startY = 198;
    } else if (settings.textPosition === 'bottom') {
      startY = COVER_H - 96 - totalTextHeight;
    } else {
      startY = Math.max(190, Math.round((COVER_H - totalTextHeight) / 2) + 28);
    }

    // Accent rule above headline
    ctx.fillStyle = settings.accentColor;
    const ruleW = 76;
    const ruleX =
      settings.textAlign === 'center'
        ? anchorX - ruleW / 2
        : settings.textAlign === 'left'
        ? anchorX
        : anchorX - ruleW;
    ctx.fillRect(ruleX, startY - hSize - 10, ruleW, 4);

    // Draw Headline
    if (settings.textShadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
    }
    ctx.font = `${settings.headlineWeight} ${hSize}px ${headlineFamily}`;
    ctx.fillStyle = settings.textColor;
    let curY = startY;
    for (const line of hLines) {
      ctx.fillText(line, anchorX, curY);
      curY += hLineHeight;
    }

    // Draw Subtitle
    if (sLines.length > 0) {
      curY += 12;
      ctx.font = `500 ${subSize}px ${secondaryFamily}`;
      ctx.fillStyle = isLight ? 'rgba(26,31,41,0.82)' : hexToRgba(settings.textColor, 0.84);
      for (const line of sLines) {
        ctx.fillText(line, anchorX, curY);
        curY += sLineHeight;
      }
    }

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // 6. Footer bar (source + date + illustrative notice)
    ctx.textAlign = 'right';
    ctx.font = `500 18px ${secondaryFamily}`;
    ctx.fillStyle = isLight ? 'rgba(26,31,41,0.68)' : hexToRgba(settings.textColor, 0.72);
    const footerParts = [settings.sourceLabel.trim(), settings.dateLabel.trim()].filter(Boolean);
    if (footerParts.length > 0) {
      ctx.fillText(footerParts.join('  ·  '), textZoneRight, COVER_H - 42);
    }

    if (settings.imageIsIllustrative && loadedImg) {
      ctx.textAlign = 'left';
      ctx.font = `500 16px ${secondaryFamily}`;
      ctx.fillStyle = isLight ? 'rgba(26,31,41,0.6)' : hexToRgba(settings.textColor, 0.65);
      ctx.fillText('صورة توضيحية', isSplit ? 48 : 44, COVER_H - 42);
    }
  }, [settings]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void renderCanvas();
    }, 80);
    return () => window.clearTimeout(id);
  }, [renderCanvas]);

  const handleSearchMedia = async () => {
    if (!mediaQuery.trim()) return;
    setMediaSearching(true);
    setMediaError(null);
    setProviderNotes([]);
    try {
      const res = await searchNewsMedia({ query: mediaQuery.trim(), limit: 8 });
      setMediaResults(res.candidates);
      const notes = res.providers
        .filter((p) => !p.configured && p.note)
        .map((p) => p.note as string);
      setProviderNotes(notes);
      if (res.candidates.length === 0) {
        setMediaError('لم يُعثر على صور مناسبة لهذا البحث. جرّب كلمات مفتاحية أبسط أو إنجليزية.');
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'تعذّر البحث عن الصور.');
    } finally {
      setMediaSearching(false);
    }
  };

  const handleSearchGlobalWithPinterest = async () => {
    const q = (mediaQuery.trim() || settings.headline.trim()).slice(0, 120);
    if (!q) return;
    setGlobalSearching(true);
    setMediaError(null);
    setProviderNotes([]);
    setPinterestHandoff(null);
    try {
      const res = await searchGlobalImages({
        query: q,
        contentType: 'news',
        title: settings.headline.trim() || q,
      });
      setPinterestHandoff(res.pinterestHandoff || null);
      const mapped: NewsMediaCandidate[] = (res.results || [])
        .filter((r) => r.provider !== 'pinterest' && r.rightsCategory !== 'rights_unclear')
        .slice(0, 12)
        .map((r) => ({
          id: r.id,
          url: r.url,
          thumbnailUrl: r.thumbUrl || r.url,
          title: r.title || r.alt || q,
          alt: r.alt || r.title || q,
          provider: r.provider,
          sourceName: r.sourceName,
          license: r.license || 'ترخيص مفتوح',
          attribution: r.attributionText || r.sourceName,
          isIllustrative: false,
        }));
      setMediaResults(mapped);
      if (mapped.length === 0) {
        setMediaError('لم تُرجع المصادر المفتوحة صوراً مطابقة موثّقة الحقوق — يمكنك استخدام روابط Pinterest أدناه كمرجع بصري أو رفع صورة من جهازك.');
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'تعذّر البحث عبر محرك الصور العالمي.');
    } finally {
      setGlobalSearching(false);
    }
  };

  const handleRemoveCoverFromNewsItem = async () => {
    if (!selectedItemId) return;
    setRemovingCover(true);
    try {
      await performNewsItemAction(selectedItemId, 'edit', {
        coverUrl: null,
        imageUrl: null,
      });
      setSettings((prev) => ({ ...prev, imageUrl: '' }));
      showToast('ok', 'تمت إزالة الغلاف دون حذف الخبر أو إعادة نشره (سيظهر تصميم المساحة الافتراضي).');
      onCoverSaved?.();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذّرت إزالة الغلاف.');
    } finally {
      setRemovingCover(false);
    }
  };

  const handleGenerateAiBackground = async () => {
    const promptBase = mediaQuery.trim() || settings.headline.trim();
    if (!promptBase) {
      showToast('err', 'أدخل وصفاً أو عنواناً للخبر لتوليد خلفية توضيحية نظيفة.');
      return;
    }
    setGeneratingBg(true);
    setMediaError(null);
    try {
      const res = await generateAiImages({
        prompt: promptBase,
        mode: 'from_content',
        contentContext: {
          title: settings.headline.trim() || promptBase,
          body: settings.subtitle.trim(),
          contentType: 'news',
        },
        imageType: 'journalistic_editorial',
        aspectRatio: '16:9',
        count: 1,
      });
      if (!res.ok || !res.images[0]?.dataUrl) {
        const msg = res.error || 'تعذّر توليد خلفية بالذكاء الاصطناعي. تحقق من إعدادات Cloudflare Workers AI أو Gemini.';
        setMediaError(msg);
        showToast('err', msg);
        return;
      }
      setSettings((prev) => ({
        ...prev,
        imageUrl: res.images[0].dataUrl,
        imageIsIllustrative: true,
      }));
      showToast(
        'ok',
        `تم توليد خلفية توضيحية صافية (${res.modelUsed}) دون نص داخلها — العنوان العربي يُضاف برمجياً فوق الغلاف.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر توليد الخلفية بالذكاء الاصطناعي.';
      setMediaError(msg);
      showToast('err', msg);
    } finally {
      setGeneratingBg(false);
    }
  };

  const handleLocalUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSettings((prev) => ({ ...prev, imageUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `almasaha-news-cover-${Date.now()}.png`;
      a.click();
      showToast('ok', 'تم تنزيل صورة الغلاف بصيغة PNG عالية الدقة (1200×675).');
    } catch {
      showToast('err', 'تعذّر تصدير PNG بسبب قيود CORS على الصورة المختارة. ارفع الصورة محلياً أو اختر صورة من Wikimedia.');
    }
  };

  const handleAttachToNewsItem = async () => {
    if (!selectedItemId) {
      showToast('err', 'اختر خبراً أولاً من القائمة لربط الغلاف به.');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    setAttaching(true);
    try {
      // Force fresh Arabic font load + re-render right before exporting so text is permanently baked
      await renderCanvas();
      if (settings.headline.trim()) {
        const textVisible = hasVisibleHeadlinePixels(
          canvas,
          COVER_W - 60,
          COVER_W - 140,
          240,
          240
        );
        if (!textVisible) {
          throw new Error('لم يظهر النص العربي بوضوح داخل اللوحة — أعد اختيار الخط أو اللون قبل الحفظ.');
        }
      }
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      await performNewsItemAction(selectedItemId, 'edit', {
        coverUrl: dataUrl,
        imageIsIllustrative: settings.imageIsIllustrative,
        coverMeta: {
          templateId: settings.templateId,
          headline: settings.headline,
          subtitle: settings.subtitle,
          categoryLabel: settings.categoryLabel,
          sourceLabel: settings.sourceLabel,
          dateLabel: settings.dateLabel,
          isBreaking: settings.isBreaking,
          headlineFont: settings.headlineFont,
          accentColor: settings.accentColor,
          bgColorStart: settings.bgColorStart,
          bgColorEnd: settings.bgColorEnd,
          textColor: settings.textColor,
          overlayOpacity: settings.overlayOpacity,
          showFrame: settings.showFrame,
          showBrandMark: settings.showBrandMark,
          isTypographicFallback: !settings.imageUrl?.trim(),
        },
      });
      showToast('ok', 'تم تثبيت النص العربي داخل الغلاف وحفظه مع نسخة احتياطية من الغلاف السابق.');
      onCoverSaved?.();
    } catch (err) {
      showToast(
        'err',
        err instanceof Error
          ? err.message
          : 'تعذّر ربط الغلاف بالخبر (تأكد من أن الصورة تدعم CORS أو ارفعها محلياً).'
      );
    } finally {
      setAttaching(false);
    }
  };

  const handleSaveTemplate = async () => {
    const name = templateName.trim();
    if (!name) return;
    const { headline: _h, subtitle: _s, imageUrl: _i, dateLabel: _d, ...reusable } = settings;
    try {
      const list = await saveCoverTemplate(name, reusable);
      setSavedTemplates(list);
      setTemplatesSource('server');
      setTemplateName('');
      showToast('ok', `تم حفظ القالب «${name}».`);
    } catch {
      const localTpl: SavedCoverTemplate = {
        id: `local-${Date.now().toString(36)}`,
        name,
        settings: reusable,
        createdAt: new Date().toISOString(),
      };
      const next = [localTpl, ...savedTemplates].slice(0, 20);
      setSavedTemplates(next);
      try {
        localStorage.setItem(LS_TEMPLATES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      setTemplatesSource('local');
      setTemplateName('');
      showToast('ok', `حُفظ القالب «${name}» محلياً في المتصفح.`);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    try {
      if (templatesSource === 'server' && !id.startsWith('local-')) {
        const list = await deleteCoverTemplate(id);
        setSavedTemplates(list);
      } else {
        const next = savedTemplates.filter((t) => t.id !== id);
        setSavedTemplates(next);
        localStorage.setItem(LS_TEMPLATES_KEY, JSON.stringify(next));
      }
    } catch {
      setSavedTemplates((prev) => prev.filter((t) => t.id !== id));
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
        <div>
          <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
            ALMASAHA COVER STUDIO — استوديو أغلفة الأخبار
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            تصميم أغلفة إخبارية عرضية (1200×675) بخطوط عربية حقيقية، مستقلة تماماً عن أرشيف المجلة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSettings(createDefaultCoverSettings())}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 dark:border-stone-700 px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            إعادة تعيين
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 dark:bg-stone-100 px-3.5 py-2 text-xs font-semibold text-white dark:text-stone-900 hover:opacity-90"
          >
            <Download className="h-3.5 w-3.5" />
            تصدير PNG
          </button>
          <button
            type="button"
            disabled={attaching || removingCover || !selectedItemId}
            onClick={() => void handleRemoveCoverFromNewsItem()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
          >
            {removingCover ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            إزالة الغلاف
          </button>
          <button
            type="button"
            disabled={attaching || removingCover || !selectedItemId}
            onClick={handleAttachToNewsItem}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {attaching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            حفظ وربط بالخبر
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-sm font-medium ${
            toast.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
          }`}
        >
          {toast.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Live Preview Column */}
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-950 p-3 shadow-sm">
            <canvas
              ref={canvasRef}
              className="w-full h-auto rounded-lg block aspect-[16/9]"
            />
          </div>

          {bgWarning && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
              {bgWarning}
            </div>
          )}

          {/* Attach News Item Selector */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-3">
            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
              ربط بغلاف خبر حالي (أخبار اليوم / المراجعة)
            </label>
            <select
              value={selectedItemId}
              onChange={(e) => handleLoadItem(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
            >
              <option value="">— اختر خبراً لجلب عنوانه وبياناته —</option>
              {items.slice(0, 60).map((it) => (
                <option key={it.id} value={it.id}>
                  [{it.status === 'published' ? 'منشور' : it.status === 'review' ? 'مراجعة' : 'انتظار'}]{' '}
                  {it.title.slice(0, 85)}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1">
                  العنوان الرئيسي
                </label>
                <input
                  value={settings.headline}
                  onChange={(e) => setSettings((p) => ({ ...p, headline: e.target.value }))}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1">
                  الوصف أو الملخص الفرعي
                </label>
                <textarea
                  rows={2}
                  value={settings.subtitle}
                  onChange={(e) => setSettings((p) => ({ ...p, subtitle: e.target.value }))}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1">
                  التصنيف
                </label>
                <input
                  value={settings.categoryLabel}
                  onChange={(e) => setSettings((p) => ({ ...p, categoryLabel: e.target.value }))}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1">
                  المصدر
                </label>
                <input
                  value={settings.sourceLabel}
                  onChange={(e) => setSettings((p) => ({ ...p, sourceLabel: e.target.value }))}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-1.5 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Independent Topic-Matched News Image Search */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-stone-800 dark:text-stone-100 flex items-center gap-1.5">
                <ImageIcon className="h-4 w-4 text-amber-600" />
                البحث عن صورة إخبارية مطابقة للموضوع
              </h4>
              <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-stone-300 dark:border-stone-700 px-2.5 py-1 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800">
                <Upload className="h-3.5 w-3.5" />
                رفع من الجهاز
                <input type="file" accept="image/*" onChange={handleLocalUpload} className="hidden" />
              </label>
            </div>
            <div className="flex gap-2">
              <input
                value={mediaQuery}
                onChange={(e) => setMediaQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleSearchMedia()}
                placeholder="مثال: بغداد، برلمان، نفط، جامعة، كرة القدم..."
                className="flex-1 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => void handleSearchMedia()}
                disabled={mediaSearching || globalSearching}
                className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 dark:bg-stone-100 px-3.5 py-2 text-xs font-semibold text-white dark:text-stone-900 disabled:opacity-50"
              >
                {mediaSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                بحث
              </button>
              <button
                type="button"
                onClick={() => void handleSearchGlobalWithPinterest()}
                disabled={mediaSearching || globalSearching}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 dark:border-stone-700 px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
              >
                {globalSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ExternalLink className="h-3.5 w-3.5" />}
                المحرك العالمي / Pinterest
              </button>
            </div>
            {pinterestHandoff && (
              <div className="rounded-lg border border-amber-300/70 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 text-[11px] space-y-1.5">
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  Pinterest (مرجع بصري فقط — لا يُعتمد تلقائياً دون مراجعة الحقوق)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {pinterestHandoff.links
                    .filter((l) => /^https?:\/\//i.test(l.url))
                    .slice(0, 4)
                    .map((link) => (
                      <a
                        key={link.id}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-400/60 bg-white/80 dark:bg-stone-900 text-amber-900 dark:text-amber-200 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>{link.label}</span>
                      </a>
                    ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={settings.imageUrl.startsWith('data:') ? '' : settings.imageUrl}
                onChange={(e) => setSettings((p) => ({ ...p, imageUrl: e.target.value }))}
                placeholder="أو الصق رابط صورة مباشر (https://...)"
                className="flex-1 min-w-[180px] rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleGenerateAiBackground()}
                disabled={generatingBg}
                title="يولّد صورة خلفية نظيفة فقط (تُوسم كصورة توضيحية) ثم يضع العنوان العربي برمجياً فوقها"
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:opacity-50"
              >
                {generatingBg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                توليد خلفية توضيحية بالذكاء الاصطناعي
              </button>
            </div>
            <p className="text-[10px] text-stone-500 dark:text-stone-400">
              ملاحظة: الصور المولّدة (Cloudflare FLUX.1 Schnell / Gemini) تُنتج صافية بدون نصوص عربية داخلها وتُوسم تلقائياً كصورة توضيحية غير فوتوغرافية، ويُرسم العنوان العربي برمجياً فوق الغلاف.
            </p>
            {mediaError && <p className="text-xs text-rose-600 dark:text-rose-400">{mediaError}</p>}
            {providerNotes.length > 0 && (
              <p className="text-[11px] text-stone-500 dark:text-stone-400">{providerNotes.join(' · ')}</p>
            )}
            {mediaResults.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {mediaResults.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        imageUrl: m.url,
                        imageIsIllustrative: m.isIllustrative,
                      }))
                    }
                    className={`group overflow-hidden rounded-lg border text-right transition ${
                      settings.imageUrl === m.url
                        ? 'border-amber-500 ring-2 ring-amber-500/30'
                        : 'border-stone-200 dark:border-stone-700 hover:border-amber-400'
                    }`}
                  >
                    <img
                      src={m.thumbnailUrl}
                      alt={m.alt}
                      className="h-20 w-full object-cover"
                    />
                    <span className="block truncate px-1.5 py-1 text-[10px] text-stone-600 dark:text-stone-300">
                      {m.sourceName}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Design Controls Column */}
        <div className="xl:col-span-5 space-y-4">
          {/* Templates */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-2.5">
            <h4 className="text-sm font-bold text-stone-800 dark:text-stone-100">قوالب التصميم الاحترافية</h4>
            <div className="grid grid-cols-1 gap-2">
              {COVER_TEMPLATE_PRESETS.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplatePreset(tpl.id)}
                  className={`rounded-lg border px-3 py-2 text-right transition ${
                    settings.templateId === tpl.id
                      ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30'
                      : 'border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800'
                  }`}
                >
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100">{tpl.label}</div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400">{tpl.description}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Typography & Layout Controls */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-3">
            <h4 className="text-sm font-bold text-stone-800 dark:text-stone-100">الخطوط والتنسيق</h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                  خط العنوان الرئيسي
                </label>
                <select
                  value={settings.headlineFont}
                  onChange={(e) => setSettings((p) => ({ ...p, headlineFont: e.target.value }))}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1.5 text-xs"
                >
                  {COVER_ARABIC_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                  <option value="custom">خط مخصّص...</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                  الخط الثانوي
                </label>
                <select
                  value={settings.secondaryFont}
                  onChange={(e) => setSettings((p) => ({ ...p, secondaryFont: e.target.value }))}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1.5 text-xs"
                >
                  {COVER_ARABIC_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {settings.headlineFont === 'custom' && (
              <input
                value={settings.customFontName}
                onChange={(e) => setSettings((p) => ({ ...p, customFontName: e.target.value }))}
                placeholder="اسم الخط المثبّت أو اسم Google Font"
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-stone-600 dark:text-stone-400 mb-1">
                  حجم العنوان: {settings.headlineSize}px
                </label>
                <input
                  type="range"
                  min={32}
                  max={72}
                  value={settings.headlineSize}
                  onChange={(e) => setSettings((p) => ({ ...p, headlineSize: Number(e.target.value) }))}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-600 dark:text-stone-400 mb-1">
                  تباعد الأسطر: {settings.lineSpacing.toFixed(2)}
                </label>
                <input
                  type="range"
                  min={1.15}
                  max={1.75}
                  step={0.05}
                  value={settings.lineSpacing}
                  onChange={(e) => setSettings((p) => ({ ...p, lineSpacing: Number(e.target.value) }))}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-600 dark:text-stone-400 mb-1">
                  شفافية التغطية: {Math.round(settings.overlayOpacity * 100)}%
                </label>
                <input
                  type="range"
                  min={0}
                  max={0.95}
                  step={0.05}
                  value={settings.overlayOpacity}
                  onChange={(e) => setSettings((p) => ({ ...p, overlayOpacity: Number(e.target.value) }))}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-600 dark:text-stone-400 mb-1">وزن الخط</label>
                <select
                  value={settings.headlineWeight}
                  onChange={(e) =>
                    setSettings((p) => ({
                      ...p,
                      headlineWeight: Number(e.target.value) as NewsCoverDesignSettings['headlineWeight'],
                    }))
                  }
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1 text-xs"
                >
                  <option value={400}>عادي (400)</option>
                  <option value={500}>متوسط (500)</option>
                  <option value={600}>شبه عريض (600)</option>
                  <option value={700}>عريض (700)</option>
                  <option value={800}>عريض جداً (800)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-stone-600 dark:text-stone-400 mb-1">المحاذاة</label>
                <div className="flex rounded-lg border border-stone-300 dark:border-stone-700 overflow-hidden text-xs">
                  {(['right', 'center', 'left'] as const).map((al) => (
                    <button
                      key={al}
                      type="button"
                      onClick={() => setSettings((p) => ({ ...p, textAlign: al }))}
                      className={`flex-1 py-1.5 font-semibold ${
                        settings.textAlign === al
                          ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                          : 'bg-white dark:bg-stone-950 text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      {al === 'right' ? 'يمين' : al === 'center' ? 'وسط' : 'يسار'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-stone-600 dark:text-stone-400 mb-1">موقع النص</label>
                <div className="flex rounded-lg border border-stone-300 dark:border-stone-700 overflow-hidden text-xs">
                  {(['top', 'middle', 'bottom'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setSettings((p) => ({ ...p, textPosition: pos }))}
                      className={`flex-1 py-1.5 font-semibold ${
                        settings.textPosition === pos
                          ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                          : 'bg-white dark:bg-stone-950 text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      {pos === 'top' ? 'أعلى' : pos === 'middle' ? 'وسط' : 'أسفل'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 pt-1">
              {[
                { key: 'textColor' as const, label: 'لون النص' },
                { key: 'accentColor' as const, label: 'التمييز' },
                { key: 'bgColorStart' as const, label: 'بداية الخلفية' },
                { key: 'bgColorEnd' as const, label: 'نهاية الخلفية' },
              ].map((c) => (
                <label key={c.key} className="block text-center">
                  <input
                    type="color"
                    value={settings[c.key]}
                    onChange={(e) => setSettings((p) => ({ ...p, [c.key]: e.target.value }))}
                    className="h-8 w-full cursor-pointer rounded border border-stone-300 dark:border-stone-700"
                  />
                  <span className="mt-0.5 block text-[10px] text-stone-500">{c.label}</span>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.isBreaking}
                  onChange={(e) => setSettings((p) => ({ ...p, isBreaking: e.target.checked }))}
                />
                شارة «عاجل»
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.textShadow}
                  onChange={(e) => setSettings((p) => ({ ...p, textShadow: e.target.checked }))}
                />
                ظل النص
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.showFrame}
                  onChange={(e) => setSettings((p) => ({ ...p, showFrame: e.target.checked }))}
                />
                إطار تحريري
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.showBrandMark}
                  onChange={(e) => setSettings((p) => ({ ...p, showBrandMark: e.target.checked }))}
                />
                شعار المساحة
              </label>
              <label className="col-span-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.imageIsIllustrative}
                  onChange={(e) => setSettings((p) => ({ ...p, imageIsIllustrative: e.target.checked }))}
                />
                إظهار تنويه «صورة توضيحية» على الغلاف
              </label>
            </div>
          </div>

          {/* Saved Favorite Templates */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-2.5">
            <h4 className="text-sm font-bold text-stone-800 dark:text-stone-100 flex items-center gap-1.5">
              <Bookmark className="h-4 w-4 text-amber-600" />
              القوالب المفضّلة المحفوظة
            </h4>
            <div className="flex gap-2">
              <input
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="اسم القالب لحفظ الإعدادات الحالية..."
                className="flex-1 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleSaveTemplate()}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
              >
                حفظ
              </button>
            </div>
            {savedTemplates.length === 0 ? (
              <p className="text-xs text-stone-500">لا توجد قوالب محفوظة بعد.</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {savedTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-center justify-between rounded-lg border border-stone-200 dark:border-stone-700 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => setSettings((prev) => ({ ...prev, ...tpl.settings }))}
                      className="text-xs font-semibold text-stone-800 dark:text-stone-100 hover:text-amber-600 text-right flex-1"
                    >
                      {tpl.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTemplate(tpl.id)}
                      className="p-1 text-stone-400 hover:text-rose-600"
                      title="حذف القالب"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ==================== Old Covers Restoration Tool (Founder / Editor-in-Chief) ==================== */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              استعادة وإصلاح الأغلفة القديمة
            </h4>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              يفحص الأغلفة المفقودة أو التالفة أو بصيغة SVG ويعيد بناء غلاف عربي مدمج مع معاينة مسبقة واحتفاظ تلقائي بالنسخة السابقة كاحتياط.
            </p>
          </div>
          <button
            type="button"
            disabled={scanningCovers}
            onClick={() => void handleScanOldCovers()}
            className="rounded-lg bg-amber-600 hover:bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {scanningCovers ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
            <span>{scanSummary ? 'إعادة فحص الأغلفة' : 'استعادة وإصلاح الأغلفة القديمة'}</span>
          </button>
        </div>

        {restoreOpen && scanSummary && (
          <div className="space-y-3 pt-2 border-t border-amber-500/20">
            <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
              تم فحص {scanSummary.total} خبر · يحتاج إصلاحاً أو تحديثاً: {scanSummary.affected}
            </p>
            {scannedCovers.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-300">
                جميع الأغلفة الحالية بصيغ سليمة ومدعومة ولا توجد أغلفة مفقودة أو SVG غير مستقرة.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto pl-1">
                {scannedCovers.map((it) => {
                  const preview = restorePreviews[it.id];
                  const isBusy = restoreBusyId === it.id;
                  const statusNote = restoreStatusMap[it.id];
                  return (
                    <div
                      key={it.id}
                      className="rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 p-3 space-y-2"
                    >
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-stone-900 dark:text-stone-100 line-clamp-2">
                          {it.title}
                        </p>
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          {it.reason}
                        </p>
                      </div>

                      {preview && (
                        <div className="space-y-1">
                          <span className="text-[10px] font-semibold text-stone-500">معاينة الغلاف الجديد قبل الاعتماد:</span>
                          <img
                            src={preview}
                            alt={it.title}
                            className="w-full aspect-[16/9] object-cover rounded-md border border-stone-200 dark:border-stone-700"
                          />
                        </div>
                      )}

                      {statusNote && (
                        <p className={`text-[11px] font-semibold ${statusNote.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}`}>
                          {statusNote.msg}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleGenerateRestorePreview(it)}
                          className="rounded-md border border-stone-300 dark:border-stone-700 px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isBusy && !preview ? 'جارٍ التوليد...' : preview ? 'إعادة توليد المعاينة' : 'معاينة الغلاف المستعاد'}
                        </button>
                        {preview && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApproveRestoreCover(it)}
                            className="rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
                          >
                            اعتماد وحفظ الغلاف
                          </button>
                        )}
                        {it.previousCoverUrl && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRevertOldCover(it.id)}
                            className="rounded-md bg-stone-200 dark:bg-stone-800 px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            تراجع عن الاستعادة
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
