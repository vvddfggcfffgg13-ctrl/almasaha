export type EditorialCoverLayout = 'classic' | 'framed' | 'clean';
export type EditorialCoverTheme = 'ink' | 'warm' | 'slate';

export interface EditorialCoverDesignInput {
  title: string;
  subtitle?: string;
  categoryName?: string;
  imageUrl?: string;
  layout: EditorialCoverLayout;
  theme: EditorialCoverTheme;
}

export interface EditorialCoverDesignOutput {
  dataUrl: string;
  file: File;
  width: number;
  height: number;
  usedBackgroundImage: boolean;
}

const COVER_WIDTH = 1200;
const COVER_HEIGHT = 675;

const THEME_PALETTES: Record<
  EditorialCoverTheme,
  {
    bgStart: string;
    bgEnd: string;
    accent: string;
    accentSoft: string;
    ink: string;
    muted: string;
    frame: string;
  }
> = {
  ink: {
    bgStart: '#141923',
    bgEnd: '#232c3d',
    accent: '#c59b57',
    accentSoft: 'rgba(197, 155, 87, 0.22)',
    ink: '#f8f5ef',
    muted: 'rgba(248, 245, 239, 0.78)',
    frame: 'rgba(197, 155, 87, 0.55)',
  },
  warm: {
    bgStart: '#3d261b',
    bgEnd: '#1f1410',
    accent: '#dfb476',
    accentSoft: 'rgba(223, 180, 118, 0.22)',
    ink: '#fcf8f2',
    muted: 'rgba(252, 248, 242, 0.80)',
    frame: 'rgba(223, 180, 118, 0.50)',
  },
  slate: {
    bgStart: '#112529',
    bgEnd: '#1b3a40',
    accent: '#d6b26f',
    accentSoft: 'rgba(214, 178, 111, 0.20)',
    ink: '#f4f7f6',
    muted: 'rgba(244, 247, 246, 0.78)',
    frame: 'rgba(214, 178, 111, 0.48)',
  },
};

function wrapArabicLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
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
        const remaining = words.slice(i).join(' ');
        let last = remaining;
        while (last.length > 4 && ctx.measureText(last).width > maxWidth) {
          last = `${last.slice(0, -2).trim()}…`;
        }
        lines.push(last);
        return lines;
      }
      current = words[i];
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

async function loadImageCorsSafe(url: string): Promise<HTMLImageElement | null> {
  if (!url.trim()) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 6500);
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

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const targetRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > targetRatio) {
    sw = img.naturalHeight * targetRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / targetRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function canvasToFile(canvas: HTMLCanvasElement, title: string): Promise<{ dataUrl: string; file: File }> {
  return new Promise((resolve, reject) => {
    let dataUrl = '';
    try {
      dataUrl = canvas.toDataURL('image/png', 0.92);
    } catch {
      reject(new Error('تعذّر تصدير صورة الغلاف بسبب قيود CORS على الصورة الخارجية. اختر صورة من أرشيف المجلة أو ارفع صورة من جهازك.'));
      return;
    }

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('تعذّر إنشاء ملف صورة الغلاف.'));
          return;
        }
        const safeName =
          title
            .trim()
            .replace(/[^\p{L}\p{N}-]+/gu, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 40) || 'almasaha-cover';
        const file = new File([blob], `${safeName}-${Date.now()}.png`, {
          type: 'image/png',
        });
        resolve({ dataUrl, file });
      },
      'image/png',
      0.92
    );
  });
}

/**
 * Generates a bespoke 1200×675 (16:9) ALMASAHA editorial cover with crisp RTL Arabic
 * typography and optional topic-matched background photography.
 */
export async function renderEditorialCoverPng(
  input: EditorialCoverDesignInput
): Promise<EditorialCoverDesignOutput> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const canvas = document.createElement('canvas');
  canvas.width = COVER_WIDTH;
  canvas.height = COVER_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('المتصفح لا يدعم إنشاء الغلاف الرسومي حالياً.');
  }

  const palette = THEME_PALETTES[input.theme];
  const bgImg = input.imageUrl ? await loadImageCorsSafe(input.imageUrl) : null;

  // Base editorial gradient
  const grad = ctx.createLinearGradient(0, 0, COVER_WIDTH, COVER_HEIGHT);
  grad.addColorStop(0, palette.bgStart);
  grad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, COVER_WIDTH, COVER_HEIGHT);

  // Subtle decorative geometric accent lines (calm & journalistic)
  ctx.save();
  ctx.strokeStyle = palette.accentSoft;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(140, 120, 260, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(140, 120, 340, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  let usedBackgroundImage = false;
  if (bgImg) {
    try {
      if (input.layout === 'framed') {
        // Framed split composition: photo window on the left, clean typography on the right
        ctx.save();
        const fx = 64;
        const fy = 68;
        const fw = 450;
        const fh = 539;
        ctx.beginPath();
        ctx.roundRect(fx, fy, fw, fh, 18);
        ctx.clip();
        drawCoverImage(ctx, bgImg, fx, fy, fw, fh);
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = palette.frame;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(fx, fy, fw, fh, 18);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        drawCoverImage(ctx, bgImg, 0, 0, COVER_WIDTH, COVER_HEIGHT);
        // Editorial scrim ensuring effortless Arabic legibility
        const scrim = ctx.createLinearGradient(0, 0, COVER_WIDTH, 0);
        if (input.layout === 'clean') {
          scrim.addColorStop(0, 'rgba(12, 16, 23, 0.25)');
          scrim.addColorStop(1, 'rgba(12, 16, 23, 0.72)');
        } else {
          scrim.addColorStop(0, 'rgba(12, 16, 23, 0.42)');
          scrim.addColorStop(0.45, 'rgba(12, 16, 23, 0.74)');
          scrim.addColorStop(1, 'rgba(12, 16, 23, 0.90)');
        }
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, COVER_WIDTH, COVER_HEIGHT);
        ctx.restore();
      }
      // Probe taint early so we gracefully fall back if an external server lacks CORS headers
      ctx.getImageData(10, 10, 1, 1);
      usedBackgroundImage = true;
    } catch {
      // Redraw clean gradient background without tainted image
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, COVER_WIDTH, COVER_HEIGHT);
      usedBackgroundImage = false;
    }
  }

  // Outer fine hairline frame for classic journalistic finish
  ctx.save();
  ctx.strokeStyle = palette.frame;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 28, COVER_WIDTH - 56, COVER_HEIGHT - 56);
  ctx.restore();

  // Configure RTL Arabic text rendering
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';

  const rightX = COVER_WIDTH - 78;
  const maxTextWidth = input.layout === 'framed' ? 560 : 880;

  // Masthead top-right
  ctx.fillStyle = palette.accent;
  ctx.font = '700 26px "Amiri", "Tajawal", "Cairo", sans-serif';
  ctx.fillText('مجلة المساحة', rightX, 64);

  ctx.fillStyle = palette.muted;
  ctx.font = '500 14px "Tajawal", "Cairo", sans-serif';
  ctx.fillText('ALMASAHA · غلاف تحريري خاص', rightX, 102);

  // Category pill-free editorial rule
  if (input.categoryName?.trim()) {
    ctx.fillStyle = palette.accent;
    ctx.fillRect(rightX - 180, 152, 180, 2.5);
    ctx.fillStyle = palette.ink;
    ctx.font = '600 20px "Tajawal", "Cairo", sans-serif';
    ctx.fillText(input.categoryName.trim(), rightX, 168);
  }

  // Clean photo layout keeps minimal bottom-right title overlay
  const titleFontSize = input.layout === 'clean' ? 46 : input.layout === 'framed' ? 48 : 54;
  const lineHeight = Math.round(titleFontSize * 1.42);
  ctx.font = `800 ${titleFontSize}px "Amiri", "Cairo", "Tajawal", serif`;
  ctx.fillStyle = palette.ink;

  const titleLines = wrapArabicLines(
    ctx,
    input.title.trim() || 'مجلة المساحة',
    maxTextWidth,
    input.layout === 'clean' ? 2 : 3
  );

  const blockStartY =
    input.layout === 'clean'
      ? COVER_HEIGHT - 120 - titleLines.length * lineHeight
      : 235;

  titleLines.forEach((line, idx) => {
    ctx.fillText(line, rightX, blockStartY + idx * lineHeight);
  });

  // Subtitle (omitted in minimal 'clean' layout)
  if (input.layout !== 'clean' && input.subtitle?.trim()) {
    ctx.font = '400 23px "Tajawal", "Cairo", sans-serif';
    ctx.fillStyle = palette.muted;
    const subLines = wrapArabicLines(ctx, input.subtitle.trim(), maxTextWidth, 2);
    const subStartY = blockStartY + titleLines.length * lineHeight + 22;
    subLines.forEach((line, idx) => {
      ctx.fillText(line, rightX, subStartY + idx * 34);
    });
  }

  // Footer rule
  ctx.fillStyle = palette.accent;
  ctx.fillRect(78, COVER_HEIGHT - 78, COVER_WIDTH - 156, 1);
  ctx.fillStyle = palette.muted;
  ctx.font = '500 15px "Tajawal", "Cairo", sans-serif';
  ctx.fillText('منصة فكرية وأدبية مستقلة', rightX, COVER_HEIGHT - 64);

  const { dataUrl, file } = await canvasToFile(canvas, input.title);
  return {
    dataUrl,
    file,
    width: COVER_WIDTH,
    height: COVER_HEIGHT,
    usedBackgroundImage,
  };
}
