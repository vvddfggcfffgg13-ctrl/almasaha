/**
 * Pure client-side image validation, safe cover URL resolution,
 * smart cropping, and resizing utilities (zero external dependencies).
 */

export const SUPPORTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export const MAX_INPUT_IMAGE_BYTES = 15 * 1024 * 1024; // 15MB before optimization
export const MAX_OUTPUT_COVER_WIDTH = 1600;

export interface CropArea {
  /** Zoom level >= 1 */
  zoom: number;
  /** Offset normalized relative to container width/height (-0.5 .. +0.5 range clamped internally) */
  offsetX: number;
  offsetY: number;
}

export interface AspectPreset {
  id: '16:9' | '16:10' | '4:3';
  label: string;
  ratio: number;
  hint: string;
}

export const COVER_ASPECT_PRESETS: AspectPreset[] = [
  { id: '16:9', label: '16:9', ratio: 16 / 9, hint: 'مثالي لغلاف القصيدة والمشاركة' },
  { id: '16:10', label: '16:10', ratio: 16 / 10, hint: 'مثالي للبطاقات' },
  { id: '4:3', label: '4:3', ratio: 4 / 3, hint: 'مثالي لبطاقات المقالات' },
];

/**
 * Safely validates and trims a cover image URL.
 * Allows https://, http://, root-relative paths (/...), blob:, and data:image/.
 */
export function resolveCoverImageUrl(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|\/(?!\/)|blob:|data:image\/)/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function isSupportedImageFile(file: File): boolean {
  if (SUPPORTED_IMAGE_TYPES.has((file.type || '').toLowerCase())) {
    return true;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ['jpg', 'jpeg', 'png', 'webp', 'avif'].includes(ext);
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذّر قراءة الصورة المختارة.'));
    img.src = src;
  });
}

export function computeCropRect(
  naturalWidth: number,
  naturalHeight: number,
  targetRatio: number,
  crop: CropArea
): { sx: number; sy: number; sw: number; sh: number } {
  const natRatio = naturalWidth / naturalHeight;
  let baseW = naturalWidth;
  let baseH = naturalHeight;

  if (natRatio > targetRatio) {
    // Source is wider than target frame
    baseW = naturalHeight * targetRatio;
    baseH = naturalHeight;
  } else {
    // Source is taller than target frame
    baseW = naturalWidth;
    baseH = naturalWidth / targetRatio;
  }

  const safeZoom = Math.max(1, Math.min(3, crop.zoom || 1));
  const sw = baseW / safeZoom;
  const sh = baseH / safeZoom;

  const maxPanX = Math.max(0, (naturalWidth - sw) / 2);
  const maxPanY = Math.max(0, (naturalHeight - sh) / 2);

  // offsetX/offsetY in [-1, 1] maps linearly across available pan range
  const clampedOffsetX = Math.max(-1, Math.min(1, crop.offsetX || 0));
  const clampedOffsetY = Math.max(-1, Math.min(1, crop.offsetY || 0));

  const centerX = naturalWidth / 2 - clampedOffsetX * maxPanX;
  const centerY = naturalHeight / 2 - clampedOffsetY * maxPanY;

  const sx = Math.max(0, Math.min(naturalWidth - sw, centerX - sw / 2));
  const sy = Math.max(0, Math.min(naturalHeight - sh, centerY - sh / 2));

  return { sx, sy, sw, sh };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function stripFileExtension(name: string): string {
  const clean = name.replace(/\.[^/.]+$/, '').trim();
  return clean.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'cover';
}

export interface ProcessedImageResult {
  file: File;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  originalBytes: number;
  outputBytes: number;
}

/**
 * Crops and resizes an image on an HTML5 canvas without stretching or distorting aspect ratio.
 * Keeps crisp cover quality while keeping file sizes fast for web and social previews.
 */
export async function processCoverImage(
  sourceFile: File,
  targetRatio: number,
  crop: CropArea = { zoom: 1, offsetX: 0, offsetY: 0 },
  maxWidth = MAX_OUTPUT_COVER_WIDTH
): Promise<ProcessedImageResult> {
  const objectUrl = URL.createObjectURL(sourceFile);
  try {
    const img = await loadImageElement(objectUrl);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) {
      throw new Error('أبعاد الصورة غير صالحة.');
    }

    const { sx, sy, sw, sh } = computeCropRect(natW, natH, targetRatio, crop);

    // Never upscale beyond source cropped width; cap at maxWidth
    const outW = Math.max(1, Math.round(Math.min(maxWidth, sw)));
    const outH = Math.max(1, Math.round(outW / targetRatio));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('تعذّر تجهيز معالج الصور في هذا المتصفح.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

    // Prefer JPEG for maximum social preview compatibility (Telegram/WhatsApp/Facebook/X)
    // and crisp photography compression, keeping PNG only if source is transparent PNG
    let outputMime = 'image/jpeg';
    let ext = 'jpg';
    let quality = 0.88;

    const srcType = (sourceFile.type || '').toLowerCase();
    if (srcType === 'image/png' && sourceFile.size < 2.5 * 1024 * 1024) {
      // Check if image actually uses transparency on a downscaled sample
      const sample = document.createElement('canvas');
      sample.width = Math.min(64, outW);
      sample.height = Math.min(64, outH);
      const sctx = sample.getContext('2d');
      if (sctx) {
        sctx.drawImage(canvas, 0, 0, sample.width, sample.height);
        const pixels = sctx.getImageData(0, 0, sample.width, sample.height).data;
        let hasAlpha = false;
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i] < 250) {
            hasAlpha = true;
            break;
          }
        }
        if (hasAlpha) {
          outputMime = 'image/png';
          ext = 'png';
          quality = 0.92;
        }
      }
    }

    let blob = await canvasToBlob(canvas, outputMime, quality);
    if (!blob && outputMime !== 'image/jpeg') {
      outputMime = 'image/jpeg';
      ext = 'jpg';
      blob = await canvasToBlob(canvas, outputMime, 0.88);
    }
    if (!blob) {
      throw new Error('تعذّر تصدير الصورة بعد المعالجة.');
    }

    const baseName = stripFileExtension(sourceFile.name);
    const file = new File([blob], `${baseName}-${outW}x${outH}.${ext}`, {
      type: outputMime,
      lastModified: Date.now(),
    });

    return {
      file,
      width: outW,
      height: outH,
      originalWidth: natW,
      originalHeight: natH,
      originalBytes: sourceFile.size,
      outputBytes: file.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
