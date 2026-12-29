import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Eye,
  FlipHorizontal,
  FlipVertical,
  Frame,
  Layers,
  LayoutTemplate,
  Minus,
  Redo2,
  RotateCcw,
  RotateCw,
  Shield,
  Sliders,
  Square,
  Sun,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import {
  DEFAULT_IMAGE_ADJUSTMENTS,
  type ImageAdjustments,
} from '../../lib/mediaStudioTypes';

export interface NonDestructiveImageEditorProps {
  imageUrl: string;
  imageTitle: string;
  initialAdjustments?: ImageAdjustments;
  defaultHeadline?: string;
  defaultSubtitle?: string;
  onSaveVersion: (result: {
    dataUrl: string;
    width: number;
    height: number;
    adjustments: ImageAdjustments;
    label: string;
    approve: boolean;
  }) => Promise<void> | void;
  onClose?: () => void;
}

type LogoVariant = 'white' | 'ivory' | 'black';

interface BaseLayer {
  id: string;
  name: string;
  x: number; // normalized 0..1 center
  y: number; // normalized 0..1 center
  opacity: number; // 0..1
}

interface TextLayer extends BaseLayer {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number; // px relative to 1280 width
  fontWeight: '400' | '500' | '600' | '700';
  color: string;
  dir: 'rtl' | 'ltr';
  align: 'right' | 'center' | 'left';
  lineHeight: number;
  letterSpacing: number;
  maxWidth: number; // normalized 0.1..0.95
  bgEnabled: boolean;
  bgColor: string;
  bgOpacity: number;
  bgPadding: number;
  bgRadius: number;
}

interface DividerLayer extends BaseLayer {
  type: 'divider';
  width: number; // normalized 0.05..0.95
  thickness: number; // px relative to 1280
  color: string;
}

interface RectLayer extends BaseLayer {
  type: 'rect';
  width: number; // normalized 0.05..0.98
  height: number; // normalized 0.02..0.95
  color: string;
  borderColor: string;
  borderWidth: number;
  radius: number;
}

interface FrameLayer extends BaseLayer {
  type: 'frame';
  inset: number; // px relative to 1280
  borderWidth: number;
  color: string;
}

interface LogoLayer extends BaseLayer {
  type: 'logo';
  variant: LogoVariant;
  size: number; // px relative to 1280 width
}

type DesignLayer = TextLayer | DividerLayer | RectLayer | FrameLayer | LogoLayer;

interface DesignSnapshot {
  adj: ImageAdjustments;
  aspectId: string;
  layers: DesignLayer[];
}

const ASPECT_OPTIONS: Array<{ id: string; label: string; ratio: number }> = [
  { id: '16:9', label: '16:9 عريض', ratio: 16 / 9 },
  { id: '16:10', label: '16:10 تحريري', ratio: 16 / 10 },
  { id: '4:3', label: '4:3 كلاسيكي', ratio: 4 / 3 },
  { id: '1:1', label: '1:1 مربع', ratio: 1 },
  { id: '3:4', label: '3:4 عمودي', ratio: 3 / 4 },
  { id: '9:16', label: '9:16 طولي', ratio: 9 / 16 },
];

const FONT_OPTIONS = [
  { value: 'IBM Plex Sans Arabic', label: 'IBM Plex Sans Arabic' },
  { value: 'Amiri', label: 'Amiri (أدبي / شعري)' },
  { value: 'Cairo', label: 'Cairo (صحفي بارز)' },
  { value: 'Tajawal', label: 'Tajawal (عصري هادئ)' },
  { value: 'Readex Pro', label: 'Readex Pro (هندسي)' },
  { value: 'Alexandria', label: 'Alexandria (تحريري)' },
  { value: 'Noto Naskh Arabic', label: 'Noto Naskh (كلاسيكي)' },
];

const LOGO_SRC_MAP: Record<LogoVariant, string> = {
  white: '/almasaha-symbol-white.svg',
  ivory: '/almasaha-symbol-ivory.svg',
  black: '/almasaha-symbol-black.svg',
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function cloneSnapshot(s: DesignSnapshot): DesignSnapshot {
  return {
    adj: { ...s.adj },
    aspectId: s.aspectId,
    layers: s.layers.map((l) => ({ ...l })),
  };
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function NonDestructiveImageEditor({
  imageUrl,
  imageTitle,
  initialAdjustments,
  defaultHeadline,
  defaultSubtitle,
  onSaveVersion,
  onClose,
}: NonDestructiveImageEditorProps) {
  const initAdj: ImageAdjustments = {
    ...DEFAULT_IMAGE_ADJUSTMENTS,
    ...(initialAdjustments || {}),
  };

  const [adj, setAdj] = useState<ImageAdjustments>(initAdj);
  const [aspectId, setAspectId] = useState('16:9');
  const [layers, setLayers] = useState<DesignLayer[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [outputWidth, setOutputWidth] = useState(1280);
  const [versionLabel, setVersionLabel] = useState('نسخة مصممة');
  const [activeTab, setActiveTab] = useState<'elements' | 'templates' | 'adjust' | 'crop' | 'overlay'>('elements');
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [corsBlocked, setCorsBlocked] = useState(false);
  const [error, setError] = useState('');
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [logoImages, setLogoImages] = useState<Partial<Record<LogoVariant, HTMLImageElement>>>({});

  // Undo / Redo stacks
  const [past, setPast] = useState<DesignSnapshot[]>([]);
  const [future, setFuture] = useState<DesignSnapshot[]>([]);
  const draggingRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    snapshotBeforeDrag: DesignSnapshot;
    moved: boolean;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ratio = ASPECT_OPTIONS.find((a) => a.id === aspectId)?.ratio ?? 16 / 9;

  const pushHistory = useCallback(
    (snapshot?: DesignSnapshot) => {
      const snap = cloneSnapshot(snapshot ?? { adj, aspectId, layers });
      setPast((prev) => [...prev.slice(-29), snap]);
      setFuture([]);
    },
    [adj, aspectId, layers]
  );

  const handleUndo = () => {
    if (past.length === 0) return;
    const prevSnap = past[past.length - 1];
    setFuture((f) => [cloneSnapshot({ adj, aspectId, layers }), ...f.slice(0, 29)]);
    setPast((p) => p.slice(0, -1));
    setAdj(prevSnap.adj);
    setAspectId(prevSnap.aspectId);
    setLayers(prevSnap.layers);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const nextSnap = future[0];
    setPast((p) => [...p.slice(-29), cloneSnapshot({ adj, aspectId, layers })]);
    setFuture((f) => f.slice(1));
    setAdj(nextSnap.adj);
    setAspectId(nextSnap.aspectId);
    setLayers(nextSnap.layers);
  };

  const handleResetAll = () => {
    pushHistory();
    setAdj({ ...DEFAULT_IMAGE_ADJUSTMENTS });
    setAspectId('16:9');
    setLayers([]);
    setSelectedId(null);
    setCompareOriginal(false);
  };

  // Preload source image
  useEffect(() => {
    setError('');
    setCorsBlocked(false);
    setLoadedImg(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => setLoadedImg(img);
    img.onerror = () => {
      const fallbackImg = new Image();
      fallbackImg.onload = () => {
        setCorsBlocked(true);
        setLoadedImg(fallbackImg);
      };
      fallbackImg.onerror = () => {
        setError('تعذّر تحميل الصورة داخل المحرر. تأكد من صلاحية الرابط.');
      };
      fallbackImg.src = imageUrl;
    };
    img.src = imageUrl;
  }, [imageUrl]);

  // Preload official ALMASAHA logo SVGs (same-origin, safe for canvas export)
  useEffect(() => {
    (['white', 'ivory', 'black'] as LogoVariant[]).forEach((variant) => {
      const img = new Image();
      img.onload = () => {
        setLogoImages((prev) => ({ ...prev, [variant]: img }));
      };
      img.src = LOGO_SRC_MAP[variant];
    });
  }, []);

  const drawCanvas = useCallback(
    (
      targetCanvas: HTMLCanvasElement,
      w: number,
      h: number,
      opts?: { showSelection?: boolean; rawOriginal?: boolean }
    ) => {
      if (!loadedImg) return;
      targetCanvas.width = w;
      targetCanvas.height = h;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      const scale = w / 1280;
      ctx.clearRect(0, 0, w, h);

      // Draw base image
      ctx.save();
      if (!opts?.rawOriginal) {
        ctx.globalAlpha = Math.max(0.2, Math.min(1, adj.opacity / 100));
        const warmthSepia = adj.warmth > 0 ? adj.warmth * 0.65 : 0;
        const coolHue = adj.warmth < 0 ? adj.warmth * 0.45 : 0;
        const shadowAdj = adj.shadows * 0.35;
        const highlightAdj = adj.highlights * 0.35;
        const effBrightness = Math.max(30, Math.min(200, adj.brightness + shadowAdj + highlightAdj));
        const effContrast = Math.max(40, Math.min(200, adj.contrast + (adj.highlights - adj.shadows) * 0.18));
        ctx.filter = `brightness(${effBrightness}%) contrast(${effContrast}%) saturate(${adj.saturation}%) hue-rotate(${adj.hueRotate + coolHue}deg) sepia(${warmthSepia}%) blur(${adj.blur * scale}px)`;
        ctx.translate(w / 2 + adj.panX * w * 0.35, h / 2 + adj.panY * h * 0.35);
        ctx.rotate((adj.rotate * Math.PI) / 180);
        ctx.scale((adj.flipX ? -1 : 1) * adj.zoom, (adj.flipY ? -1 : 1) * adj.zoom);
      } else {
        ctx.translate(w / 2, h / 2);
      }

      const natRatio = loadedImg.naturalWidth / Math.max(1, loadedImg.naturalHeight);
      const targetRatio = w / Math.max(1, h);
      let drawW = w;
      let drawH = h;
      if (natRatio > targetRatio) {
        drawH = h;
        drawW = h * natRatio;
      } else {
        drawW = w;
        drawH = w / natRatio;
      }
      ctx.drawImage(loadedImg, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      if (opts?.rawOriginal) return;

      // Optional color / gradient overlay
      if (adj.overlayOpacity > 0) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(0.9, adj.overlayOpacity));
        if (adj.gradientEnabled) {
          const grad = ctx.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, adj.overlayColor);
          grad.addColorStop(1, adj.gradientColorEnd);
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = adj.overlayColor;
        }
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // Draw design layers in order
      for (const layer of layers) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        const cx = layer.x * w;
        const cy = layer.y * h;
        let selBox: { x: number; y: number; w: number; h: number } | null = null;

        if (layer.type === 'rect') {
          const rw = layer.width * w;
          const rh = layer.height * h;
          const rx = cx - rw / 2;
          const ry = cy - rh / 2;
          drawRoundRect(ctx, rx, ry, rw, rh, layer.radius * scale);
          ctx.fillStyle = layer.color;
          ctx.fill();
          if (layer.borderWidth > 0) {
            ctx.lineWidth = layer.borderWidth * scale;
            ctx.strokeStyle = layer.borderColor;
            ctx.stroke();
          }
          selBox = { x: rx, y: ry, w: rw, h: rh };
        } else if (layer.type === 'frame') {
          const inset = layer.inset * scale;
          const stroke = Math.max(1, layer.borderWidth * scale);
          ctx.lineWidth = stroke;
          ctx.strokeStyle = layer.color;
          ctx.strokeRect(inset, inset, Math.max(0, w - inset * 2), Math.max(0, h - inset * 2));
        } else if (layer.type === 'divider') {
          const dw = layer.width * w;
          const dh = Math.max(1, layer.thickness * scale);
          ctx.fillStyle = layer.color;
          ctx.fillRect(cx - dw / 2, cy - dh / 2, dw, dh);
          selBox = { x: cx - dw / 2 - 6, y: cy - dh / 2 - 8, w: dw + 12, h: dh + 16 };
        } else if (layer.type === 'logo') {
          const logoImg = logoImages[layer.variant];
          const ls = layer.size * scale;
          if (logoImg) {
            const aspect = logoImg.naturalWidth / Math.max(1, logoImg.naturalHeight || 1);
            const lw = aspect >= 1 ? ls : ls * aspect;
            const lh = aspect >= 1 ? ls / aspect : ls;
            ctx.drawImage(logoImg, cx - lw / 2, cy - lh / 2, lw, lh);
            selBox = { x: cx - lw / 2 - 6, y: cy - lh / 2 - 6, w: lw + 12, h: lh + 12 };
          }
        } else if (layer.type === 'text') {
          const fSize = Math.max(10, layer.fontSize * scale);
          ctx.font = `${layer.fontWeight} ${fSize}px "${layer.fontFamily}", "IBM Plex Sans Arabic", sans-serif`;
          ctx.direction = layer.dir;
          ctx.textBaseline = 'middle';
          ctx.textAlign = layer.align;
          if ('letterSpacing' in ctx && typeof (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing === 'string') {
            (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${layer.letterSpacing * scale}px`;
          }

          const maxTextW = Math.max(60, layer.maxWidth * w);
          const lines = wrapCanvasLines(ctx, layer.text || ' ', maxTextW);
          const lineH = fSize * layer.lineHeight;
          const totalH = lines.length * lineH;
          const measuredMax = Math.max(
            40,
            ...lines.map((line) => ctx.measureText(line || ' ').width)
          );
          const boxW = Math.min(maxTextW + layer.bgPadding * 2 * scale, measuredMax + layer.bgPadding * 2 * scale);
          const boxH = totalH + layer.bgPadding * 2 * scale;
          const boxX = cx - boxW / 2;
          const boxY = cy - boxH / 2;

          if (layer.bgEnabled) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity * layer.bgOpacity));
            drawRoundRect(ctx, boxX, boxY, boxW, boxH, layer.bgRadius * scale);
            ctx.fillStyle = layer.bgColor;
            ctx.fill();
            ctx.restore();
          }

          ctx.fillStyle = layer.color;
          if (!layer.bgEnabled) {
            ctx.shadowColor = 'rgba(0,0,0,0.45)';
            ctx.shadowBlur = 10 * scale;
            ctx.shadowOffsetY = 2 * scale;
          }

          const textAnchorX =
            layer.align === 'right'
              ? cx + boxW / 2 - layer.bgPadding * scale
              : layer.align === 'left'
              ? cx - boxW / 2 + layer.bgPadding * scale
              : cx;

          lines.forEach((line, idx) => {
            const ly = cy - totalH / 2 + idx * lineH + lineH / 2;
            ctx.fillText(line, textAnchorX, ly, maxTextW);
          });

          selBox = { x: boxX - 4, y: boxY - 4, w: boxW + 8, h: boxH + 8 };
        }

        // Draw subtle dashed selection outline on preview only
        if (opts?.showSelection && selBox && layer.id === selectedId) {
          ctx.save();
          ctx.globalAlpha = 1;
          ctx.shadowColor = 'transparent';
          ctx.lineWidth = Math.max(1.5, 2 * scale);
          ctx.setLineDash([6 * scale, 4 * scale]);
          ctx.strokeStyle = '#38bdf8';
          ctx.strokeRect(selBox.x, selBox.y, selBox.w, selBox.h);
          ctx.restore();
        }
        ctx.restore();
      }
    },
    [loadedImg, adj, layers, logoImages, selectedId]
  );

  useEffect(() => {
    if (!canvasRef.current || !loadedImg) return;
    const previewW = 960;
    const previewH = Math.round(previewW / ratio);
    drawCanvas(canvasRef.current, previewW, previewH, {
      showSelection: !compareOriginal,
      rawOriginal: compareOriginal,
    });
  }, [drawCanvas, loadedImg, ratio, compareOriginal]);

  // Pointer hit-testing for dragging elements on canvas (mouse + touch)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (compareOriginal || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);

    // Search top-most draggable layer near pointer
    let hit: DesignLayer | null = null;
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      if (l.type === 'frame') continue;
      const distX = Math.abs(nx - l.x);
      const distY = Math.abs(ny - l.y);
      const thresholdX = l.type === 'text' ? Math.max(0.18, l.maxWidth * 0.5) : l.type === 'divider' ? Math.max(0.12, l.width * 0.5) : l.type === 'rect' ? Math.max(0.1, l.width * 0.5) : 0.08;
      const thresholdY = l.type === 'rect' ? Math.max(0.08, l.height * 0.5) : l.type === 'text' ? 0.11 : 0.08;
      if (distX <= thresholdX && distY <= thresholdY) {
        hit = l;
        break;
      }
    }

    if (hit) {
      setSelectedId(hit.id);
      draggingRef.current = {
        id: hit.id,
        startX: nx,
        startY: ny,
        origX: hit.x,
        origY: hit.y,
        snapshotBeforeDrag: cloneSnapshot({ adj, aspectId, layers }),
        moved: false,
      };
      canvasRef.current.setPointerCapture(e.pointerId);
    } else {
      setSelectedId(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = draggingRef.current;
    if (!drag || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    const nextX = Math.max(0.04, Math.min(0.96, drag.origX + (nx - drag.startX)));
    const nextY = Math.max(0.04, Math.min(0.96, drag.origY + (ny - drag.startY)));
    if (Math.abs(nx - drag.startX) > 0.004 || Math.abs(ny - drag.startY) > 0.004) {
      drag.moved = true;
    }
    setLayers((prev) =>
      prev.map((l) => (l.id === drag.id ? { ...l, x: nextX, y: nextY } : l))
    );
  };

  const handleCanvasPointerUp = () => {
    const drag = draggingRef.current;
    if (drag?.moved) {
      setPast((p) => [...p.slice(-29), drag.snapshotBeforeDrag]);
      setFuture([]);
    }
    draggingRef.current = null;
  };

  const addTextLayer = (preset: 'headline' | 'subtitle' | 'caption' | 'quote') => {
    pushHistory();
    const baseText =
      preset === 'headline'
        ? defaultHeadline?.trim() || 'عنوان رئيسي هنا'
        : preset === 'subtitle'
        ? defaultSubtitle?.trim() || 'عنوان فرعي أو وصف مختصر'
        : preset === 'quote'
        ? '«اكتب هنا الاقتباس أو بيت الشعر»'
        : 'نص توضيحي — مجلة المساحة';
    const layer: TextLayer = {
      id: makeId('txt'),
      name:
        preset === 'headline'
          ? 'عنوان رئيسي'
          : preset === 'subtitle'
          ? 'عنوان فرعي'
          : preset === 'quote'
          ? 'اقتباس'
          : 'نص توضيحي',
      type: 'text',
      text: baseText,
      x: 0.5,
      y: preset === 'headline' ? 0.66 : preset === 'subtitle' ? 0.78 : preset === 'quote' ? 0.5 : 0.88,
      opacity: 1,
      fontFamily: preset === 'quote' ? 'Amiri' : 'IBM Plex Sans Arabic',
      fontSize: preset === 'headline' ? 54 : preset === 'quote' ? 46 : preset === 'subtitle' ? 28 : 22,
      fontWeight: preset === 'headline' ? '700' : preset === 'quote' ? '400' : '500',
      color: '#FFFFFF',
      dir: 'rtl',
      align: preset === 'quote' ? 'center' : 'right',
      lineHeight: preset === 'quote' ? 1.55 : 1.32,
      letterSpacing: 0,
      maxWidth: 0.82,
      bgEnabled: preset === 'caption',
      bgColor: '#000000',
      bgOpacity: 0.55,
      bgPadding: 14,
      bgRadius: 12,
    };
    setLayers((prev) => [...prev, layer]);
    setSelectedId(layer.id);
  };

  const addDivider = () => {
    pushHistory();
    const layer: DividerLayer = {
      id: makeId('div'),
      name: 'فاصل أفقي',
      type: 'divider',
      x: 0.5,
      y: 0.72,
      opacity: 0.92,
      width: 0.28,
      thickness: 4,
      color: '#38BDF8',
    };
    setLayers((prev) => [...prev, layer]);
    setSelectedId(layer.id);
  };

  const addRect = () => {
    pushHistory();
    const layer: RectLayer = {
      id: makeId('rect'),
      name: 'شكل هندسي',
      type: 'rect',
      x: 0.5,
      y: 0.75,
      opacity: 0.65,
      width: 0.86,
      height: 0.22,
      color: '#0B1220',
      borderColor: '#FFFFFF',
      borderWidth: 0,
      radius: 18,
    };
    setLayers((prev) => [...prev, layer]);
    setSelectedId(layer.id);
  };

  const addFrame = () => {
    pushHistory();
    const layer: FrameLayer = {
      id: makeId('frm'),
      name: 'إطار تحريري',
      type: 'frame',
      x: 0.5,
      y: 0.5,
      opacity: 0.6,
      inset: 28,
      borderWidth: 2,
      color: '#FFFFFF',
    };
    setLayers((prev) => [...prev, layer]);
    setSelectedId(layer.id);
  };

  const addLogo = (variant: LogoVariant = 'white') => {
    pushHistory();
    const layer: LogoLayer = {
      id: makeId('logo'),
      name: 'شعار المساحة',
      type: 'logo',
      variant,
      x: 0.1,
      y: 0.12,
      opacity: 0.92,
      size: 68,
    };
    setLayers((prev) => [...prev, layer]);
    setSelectedId(layer.id);
  };

  const applyTemplate = (id: 'news' | 'article' | 'poem' | 'quote' | 'clean') => {
    pushHistory();
    const titleText = defaultHeadline?.trim() || imageTitle || 'عنوان المادة';
    const subText = defaultSubtitle?.trim() || 'مجلة المساحة الثقافية';

    if (id === 'clean') {
      setLayers([]);
      setAdj((p) => ({ ...p, overlayOpacity: 0, gradientEnabled: false }));
      setSelectedId(null);
      return;
    }

    if (id === 'news') {
      setAdj((p) => ({
        ...p,
        overlayOpacity: 0.68,
        gradientEnabled: true,
        overlayColor: 'rgba(0,0,0,0.05)',
        gradientColorEnd: '#060A14',
      }));
      const div: DividerLayer = {
        id: makeId('div'),
        name: 'فاصل خبري',
        type: 'divider',
        x: 0.82,
        y: 0.63,
        opacity: 1,
        width: 0.16,
        thickness: 5,
        color: '#2563EB',
      };
      const head: TextLayer = {
        id: makeId('txt'),
        name: 'عنوان الخبر',
        type: 'text',
        text: titleText,
        x: 0.5,
        y: 0.74,
        opacity: 1,
        fontFamily: 'Cairo',
        fontSize: 52,
        fontWeight: '700',
        color: '#FFFFFF',
        dir: 'rtl',
        align: 'right',
        lineHeight: 1.28,
        letterSpacing: 0,
        maxWidth: 0.84,
        bgEnabled: false,
        bgColor: '#000000',
        bgOpacity: 0.5,
        bgPadding: 10,
        bgRadius: 8,
      };
      const sub: TextLayer = {
        id: makeId('txt'),
        name: 'تفصيل الخبر',
        type: 'text',
        text: subText,
        x: 0.5,
        y: 0.87,
        opacity: 0.9,
        fontFamily: 'IBM Plex Sans Arabic',
        fontSize: 24,
        fontWeight: '500',
        color: '#DCE7F9',
        dir: 'rtl',
        align: 'right',
        lineHeight: 1.35,
        letterSpacing: 0,
        maxWidth: 0.84,
        bgEnabled: false,
        bgColor: '#000000',
        bgOpacity: 0.5,
        bgPadding: 8,
        bgRadius: 8,
      };
      const logo: LogoLayer = {
        id: makeId('logo'),
        name: 'شعار المساحة',
        type: 'logo',
        variant: 'white',
        x: 0.08,
        y: 0.12,
        opacity: 0.9,
        size: 60,
      };
      setLayers([div, head, sub, logo]);
      setSelectedId(head.id);
      return;
    }

    if (id === 'article') {
      setAdj((p) => ({
        ...p,
        overlayOpacity: 0.58,
        gradientEnabled: true,
        overlayColor: 'rgba(10,14,24,0.1)',
        gradientColorEnd: '#0B1120',
      }));
      const frame: FrameLayer = {
        id: makeId('frm'),
        name: 'إطار المقال',
        type: 'frame',
        x: 0.5,
        y: 0.5,
        opacity: 0.35,
        inset: 30,
        borderWidth: 2,
        color: '#FFFFFF',
      };
      const head: TextLayer = {
        id: makeId('txt'),
        name: 'عنوان المقال',
        type: 'text',
        text: titleText,
        x: 0.5,
        y: 0.68,
        opacity: 1,
        fontFamily: 'Readex Pro',
        fontSize: 54,
        fontWeight: '700',
        color: '#FFFFFF',
        dir: 'rtl',
        align: 'center',
        lineHeight: 1.32,
        letterSpacing: 0,
        maxWidth: 0.82,
        bgEnabled: false,
        bgColor: '#000000',
        bgOpacity: 0.5,
        bgPadding: 10,
        bgRadius: 10,
      };
      const div: DividerLayer = {
        id: makeId('div'),
        name: 'فاصل أنيق',
        type: 'divider',
        x: 0.5,
        y: 0.8,
        opacity: 0.8,
        width: 0.18,
        thickness: 3,
        color: '#E6DCC8',
      };
      const sub: TextLayer = {
        id: makeId('txt'),
        name: 'عنوان فرعي',
        type: 'text',
        text: subText,
        x: 0.5,
        y: 0.86,
        opacity: 0.9,
        fontFamily: 'IBM Plex Sans Arabic',
        fontSize: 23,
        fontWeight: '500',
        color: '#E6DCC8',
        dir: 'rtl',
        align: 'center',
        lineHeight: 1.35,
        letterSpacing: 0,
        maxWidth: 0.78,
        bgEnabled: false,
        bgColor: '#000000',
        bgOpacity: 0.5,
        bgPadding: 8,
        bgRadius: 8,
      };
      const logo: LogoLayer = {
        id: makeId('logo'),
        name: 'شعار المساحة',
        type: 'logo',
        variant: 'ivory',
        x: 0.5,
        y: 0.14,
        opacity: 0.92,
        size: 62,
      };
      setLayers([frame, head, div, sub, logo]);
      setSelectedId(head.id);
      return;
    }

    if (id === 'poem') {
      setAdj((p) => ({
        ...p,
        warmth: 12,
        overlayOpacity: 0.55,
        gradientEnabled: false,
        overlayColor: '#1A1410',
      }));
      const frame: FrameLayer = {
        id: makeId('frm'),
        name: 'إطار شعري',
        type: 'frame',
        x: 0.5,
        y: 0.5,
        opacity: 0.45,
        inset: 38,
        borderWidth: 2,
        color: '#E6D8B8',
      };
      const head: TextLayer = {
        id: makeId('txt'),
        name: 'عنوان القصيدة',
        type: 'text',
        text: titleText,
        x: 0.5,
        y: 0.47,
        opacity: 1,
        fontFamily: 'Amiri',
        fontSize: 64,
        fontWeight: '700',
        color: '#FAF3E3',
        dir: 'rtl',
        align: 'center',
        lineHeight: 1.45,
        letterSpacing: 0,
        maxWidth: 0.78,
        bgEnabled: false,
        bgColor: '#000000',
        bgOpacity: 0.5,
        bgPadding: 12,
        bgRadius: 10,
      };
      const sub: TextLayer = {
        id: makeId('txt'),
        name: 'اسم الشاعر',
        type: 'text',
        text: subText,
        x: 0.5,
        y: 0.65,
        opacity: 0.9,
        fontFamily: 'Amiri',
        fontSize: 30,
        fontWeight: '400',
        color: '#E6D8B8',
        dir: 'rtl',
        align: 'center',
        lineHeight: 1.4,
        letterSpacing: 0,
        maxWidth: 0.72,
        bgEnabled: false,
        bgColor: '#000000',
        bgOpacity: 0.5,
        bgPadding: 8,
        bgRadius: 8,
      };
      const logo: LogoLayer = {
        id: makeId('logo'),
        name: 'شعار المساحة',
        type: 'logo',
        variant: 'ivory',
        x: 0.5,
        y: 0.83,
        opacity: 0.85,
        size: 56,
      };
      setLayers([frame, head, sub, logo]);
      setSelectedId(head.id);
      return;
    }

    // quote card
    setAdj((p) => ({
      ...p,
      overlayOpacity: 0.62,
      gradientEnabled: false,
      overlayColor: '#0B1220',
    }));
    const box: RectLayer = {
      id: makeId('rect'),
      name: 'خلفية الاقتباس',
      type: 'rect',
      x: 0.5,
      y: 0.5,
      opacity: 0.55,
      width: 0.84,
      height: 0.64,
      color: '#0F172A',
      borderColor: '#94A3B8',
      borderWidth: 2,
      radius: 22,
    };
    const quoteText: TextLayer = {
      id: makeId('txt'),
      name: 'نص الاقتباس',
      type: 'text',
      text: `«${titleText}»`,
      x: 0.5,
      y: 0.47,
      opacity: 1,
      fontFamily: 'Amiri',
      fontSize: 48,
      fontWeight: '400',
      color: '#FFFFFF',
      dir: 'rtl',
      align: 'center',
      lineHeight: 1.55,
      letterSpacing: 0,
      maxWidth: 0.74,
      bgEnabled: false,
      bgColor: '#000000',
      bgOpacity: 0.5,
      bgPadding: 10,
      bgRadius: 10,
    };
    const attr: TextLayer = {
      id: makeId('txt'),
      name: 'المصدر',
      type: 'text',
      text: subText,
      x: 0.5,
      y: 0.7,
      opacity: 0.88,
      fontFamily: 'IBM Plex Sans Arabic',
      fontSize: 22,
      fontWeight: '600',
      color: '#93C5FD',
      dir: 'rtl',
      align: 'center',
      lineHeight: 1.35,
      letterSpacing: 0,
      maxWidth: 0.7,
      bgEnabled: false,
      bgColor: '#000000',
      bgOpacity: 0.5,
      bgPadding: 8,
      bgRadius: 8,
    };
    setLayers([box, quoteText, attr]);
    setSelectedId(quoteText.id);
  };

  const selectedLayer = layers.find((l) => l.id === selectedId) || null;

  const updateLayer = <T extends DesignLayer>(id: string, patch: Partial<T>) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? ({ ...l, ...patch } as DesignLayer) : l)));
  };

  const deleteLayer = (id: string) => {
    pushHistory();
    setLayers((prev) => prev.filter((l) => l.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const duplicateLayer = (layer: DesignLayer) => {
    pushHistory();
    const copy: DesignLayer = {
      ...layer,
      id: makeId(layer.type),
      name: `${layer.name} (نسخة)`,
      x: Math.min(0.92, layer.x + 0.03),
      y: Math.min(0.92, layer.y + 0.04),
    };
    setLayers((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  };

  const moveLayerOrder = (id: string, delta: 1 | -1) => {
    pushHistory();
    setLayers((prev) => {
      const idx = prev.findIndex((l) => l.id === id);
      const nextIdx = idx + delta;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const exportDataUrl = (): { dataUrl: string; width: number; height: number } => {
    const outW = Math.max(480, Math.min(2000, outputWidth));
    const outH = Math.round(outW / ratio);
    const off = document.createElement('canvas');
    drawCanvas(off, outW, outH, { showSelection: false, rawOriginal: false });
    return {
      dataUrl: off.toDataURL('image/jpeg', 0.92),
      width: outW,
      height: outH,
    };
  };

  const handleSave = async (approve: boolean) => {
    if (corsBlocked) {
      setError('هذا الرابط الخارجي يمنع التصدير المباشر (CORS). ارفع صورة من جهازك لتحريرها وحفظ نسخة مصممة.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const exported = exportDataUrl();
      await onSaveVersion({
        dataUrl: exported.dataUrl,
        width: exported.width,
        height: exported.height,
        adjustments: adj,
        label: versionLabel.trim() || 'نسخة مصممة',
        approve,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تصدير النسخة المصممة.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = () => {
    if (corsBlocked) {
      setError('المصدر الخارجي يمنع تنزيل النسخة المصممة مباشرة (CORS).');
      return;
    }
    try {
      const exported = exportDataUrl();
      const a = document.createElement('a');
      a.href = exported.dataUrl;
      a.download = `almasaha-design-${Date.now()}.jpg`;
      a.click();
    } catch {
      setError('تعذّر تنزيل الصورة.');
    }
  };

  const updateAdj = <K extends keyof ImageAdjustments>(key: K, val: ImageAdjustments[K]) => {
    setAdj((prev) => ({ ...prev, [key]: val }));
  };

  return (
    <div className="ios-card-lg bg-surface hairline overflow-hidden" dir="rtl">
      {/* Header */}
      <div className="px-4 sm:px-5 py-3 border-b border-divider flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-ink truncate">
            محرر تصميم الصور (غير مدمّر للأصل)
          </h3>
          <p className="text-[11px] text-ink-muted truncate">
            {imageTitle} — اسحب العناصر فوق الصورة، وتُحفظ كنسخة مستقلة دون استبدال الأصل.
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            title="تراجع"
            className="w-8 h-8 rounded-lg bg-surface-subtle text-ink-secondary hover:text-ink inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            title="إعادة"
            className="w-8 h-8 rounded-lg bg-surface-subtle text-ink-secondary hover:text-ink inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCompareOriginal((v) => !v)}
            className={`px-2.5 h-8 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
              compareOriginal ? 'bg-accent text-white' : 'bg-surface-subtle text-ink-secondary hover:text-ink'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{compareOriginal ? 'عرض التصميم' : 'مقارنة الأصل'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetAll}
            className="px-2.5 h-8 rounded-lg bg-surface-subtle text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">إعادة ضبط</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المحرر"
              className="w-8 h-8 rounded-lg bg-surface-subtle text-ink-secondary hover:text-ink inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-0">
        {/* Live Interactive Canvas */}
        <div className="lg:col-span-7 p-3 sm:p-5 bg-surface-subtle/50 flex flex-col items-center justify-center gap-2.5">
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            className={`w-full max-h-[460px] object-contain rounded-xl bg-black/90 shadow-sm touch-none ${
              compareOriginal ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
            }`}
          />
          <p className="text-[11px] text-ink-muted text-center">
            {compareOriginal
              ? 'تعرض الآن الصورة الأصلية بدون أي تعديلات.'
              : 'انقر على أي نص أو عنصر فوق الصورة واسحبه لتغيير موقعه.'}
          </p>
          {corsBlocked && (
            <p className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/20 px-3 py-2 rounded-xl text-center">
              المعاينة متاحة، لكن المصدر الخارجي يمنع التصدير (CORS). ارفع الصورة من جهازك لتصميمها وحفظها بحرية.
            </p>
          )}
          {error && (
            <p className="text-[11px] text-red-700 dark:text-red-300 bg-red-500/10 px-3 py-2 rounded-xl text-center">
              {error}
            </p>
          )}
        </div>

        {/* Clean Tabbed Inspector */}
        <div className="lg:col-span-5 p-4 border-t lg:border-t-0 lg:border-r border-divider flex flex-col gap-3.5 max-h-[600px] overflow-y-auto">
          {/* 5 Simple Groups */}
          <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-surface-subtle">
            {([
              { id: 'elements', label: 'عناصر', icon: Layers },
              { id: 'templates', label: 'قوالب', icon: LayoutTemplate },
              { id: 'adjust', label: 'ألوان', icon: Sun },
              { id: 'crop', label: 'قص', icon: RotateCw },
              { id: 'overlay', label: 'طبقة', icon: Sliders },
            ] as const).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`py-1.5 px-1 rounded-lg text-[10px] font-semibold inline-flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                    activeTab === t.id ? 'bg-surface text-accent shadow-xs' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: Elements + Context-aware Properties */}
          {activeTab === 'elements' && (
            <div className="space-y-3">
              {/* Quick Add Buttons */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => addTextLayer('headline')}
                  className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>عنوان رئيسي</span>
                </button>
                <button
                  type="button"
                  onClick={() => addTextLayer('subtitle')}
                  className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Type className="w-3 h-3" />
                  <span>عنوان فرعي</span>
                </button>
                <button
                  type="button"
                  onClick={() => addTextLayer('caption')}
                  className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Type className="w-3 h-3" />
                  <span>نص توضيحي</span>
                </button>
                <button
                  type="button"
                  onClick={() => addTextLayer('quote')}
                  className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Type className="w-3 h-3" />
                  <span>اقتباس / بيت</span>
                </button>
                <button
                  type="button"
                  onClick={addDivider}
                  className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>فاصل أفقي</span>
                </button>
                <button
                  type="button"
                  onClick={addRect}
                  className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>شكل هندسي</span>
                </button>
                <button
                  type="button"
                  onClick={addFrame}
                  className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Frame className="w-3.5 h-3.5" />
                  <span>إطار</span>
                </button>
                <button
                  type="button"
                  onClick={() => addLogo('white')}
                  className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>شعار المساحة</span>
                </button>
              </div>

              {/* Layer List */}
              {layers.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-divider">
                  <p className="text-[11px] font-semibold text-ink-secondary">الطبقات ({layers.length}):</p>
                  <div className="space-y-1 max-h-[120px] overflow-y-auto">
                    {[...layers].reverse().map((l) => {
                      const active = l.id === selectedId;
                      return (
                        <div
                          key={l.id}
                          onClick={() => setSelectedId(l.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] flex items-center justify-between gap-2 cursor-pointer border ${
                            active
                              ? 'bg-accent-soft border-accent text-accent font-semibold'
                              : 'bg-canvas border-transparent text-ink-secondary hover:text-ink'
                          }`}
                        >
                          <span className="truncate flex-1">
                            {l.type === 'text' ? l.text.slice(0, 26) || l.name : l.name}
                          </span>
                          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button type="button" onClick={() => moveLayerOrder(l.id, 1)} title="تقديم" className="p-0.5 hover:text-ink cursor-pointer">
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button type="button" onClick={() => moveLayerOrder(l.id, -1)} title="تأخير" className="p-0.5 hover:text-ink cursor-pointer">
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button type="button" onClick={() => duplicateLayer(l)} title="تكرار" className="p-0.5 hover:text-ink cursor-pointer">
                              <Copy className="w-3 h-3" />
                            </button>
                            <button type="button" onClick={() => deleteLayer(l.id)} title="حذف" className="p-0.5 text-rose-600 cursor-pointer">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selected Element Inspector (shown ONLY when an element is selected) */}
              {selectedLayer && (
                <div className="p-3 rounded-xl bg-surface-subtle/70 hairline space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-ink">
                      خصائص: {selectedLayer.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteLayer(selectedLayer.id)}
                      className="text-[11px] text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>حذف</span>
                    </button>
                  </div>

                  {selectedLayer.type === 'text' && (
                    <div className="space-y-2.5">
                      <textarea
                        rows={2}
                        dir={selectedLayer.dir}
                        value={selectedLayer.text}
                        onChange={(e) => updateLayer<TextLayer>(selectedLayer.id, { text: e.target.value })}
                        className="w-full p-2 rounded-lg bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                      />

                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={selectedLayer.fontFamily}
                          onChange={(e) => updateLayer<TextLayer>(selectedLayer.id, { fontFamily: e.target.value })}
                          className="h-8 px-2 rounded-lg bg-canvas hairline text-[11px] text-ink"
                        >
                          {FONT_OPTIONS.map((f) => (
                            <option key={f.value} value={f.value}>{f.label}</option>
                          ))}
                        </select>
                        <select
                          value={selectedLayer.fontWeight}
                          onChange={(e) =>
                            updateLayer<TextLayer>(selectedLayer.id, {
                              fontWeight: e.target.value as TextLayer['fontWeight'],
                            })
                          }
                          className="h-8 px-2 rounded-lg bg-canvas hairline text-[11px] text-ink"
                        >
                          <option value="400">عادي (400)</option>
                          <option value="500">متوسط (500)</option>
                          <option value="600">نصف عريض (600)</option>
                          <option value="700">عريض (700)</option>
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5 text-[11px] text-ink-secondary">
                          <span>اللون</span>
                          <input
                            type="color"
                            value={selectedLayer.color}
                            onChange={(e) => updateLayer<TextLayer>(selectedLayer.id, { color: e.target.value })}
                            className="w-6 h-6 rounded cursor-pointer"
                          />
                        </label>
                        <div className="flex gap-1 mr-auto">
                          <button
                            type="button"
                            onClick={() => updateLayer<TextLayer>(selectedLayer.id, { dir: selectedLayer.dir === 'rtl' ? 'ltr' : 'rtl' })}
                            className="px-2 h-7 rounded bg-canvas hairline text-[10px] font-bold text-ink cursor-pointer"
                          >
                            {selectedLayer.dir.toUpperCase()}
                          </button>
                          {([
                            { id: 'right', icon: AlignRight },
                            { id: 'center', icon: AlignCenter },
                            { id: 'left', icon: AlignLeft },
                          ] as const).map((al) => {
                            const Icon = al.icon;
                            return (
                              <button
                                key={al.id}
                                type="button"
                                onClick={() => updateLayer<TextLayer>(selectedLayer.id, { align: al.id })}
                                className={`w-7 h-7 rounded inline-flex items-center justify-center cursor-pointer ${
                                  selectedLayer.align === al.id ? 'bg-accent text-white' : 'bg-canvas text-ink-secondary'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[10px] text-ink-secondary">
                        <label className="space-y-0.5">
                          <span>الحجم ({selectedLayer.fontSize}px)</span>
                          <input
                            type="range"
                            min={16}
                            max={110}
                            value={selectedLayer.fontSize}
                            onChange={(e) => updateLayer<TextLayer>(selectedLayer.id, { fontSize: Number(e.target.value) })}
                            className="w-full accent-[var(--brand-accent)]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span>الشفافية ({Math.round(selectedLayer.opacity * 100)}%)</span>
                          <input
                            type="range"
                            min={0.15}
                            max={1}
                            step={0.05}
                            value={selectedLayer.opacity}
                            onChange={(e) => updateLayer<TextLayer>(selectedLayer.id, { opacity: Number(e.target.value) })}
                            className="w-full accent-[var(--brand-accent)]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span>تباعد الأسطر ({selectedLayer.lineHeight.toFixed(2)})</span>
                          <input
                            type="range"
                            min={1.05}
                            max={2.2}
                            step={0.05}
                            value={selectedLayer.lineHeight}
                            onChange={(e) => updateLayer<TextLayer>(selectedLayer.id, { lineHeight: Number(e.target.value) })}
                            className="w-full accent-[var(--brand-accent)]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span>العرض ({Math.round(selectedLayer.maxWidth * 100)}%)</span>
                          <input
                            type="range"
                            min={0.25}
                            max={0.94}
                            step={0.02}
                            value={selectedLayer.maxWidth}
                            onChange={(e) => updateLayer<TextLayer>(selectedLayer.id, { maxWidth: Number(e.target.value) })}
                            className="w-full accent-[var(--brand-accent)]"
                          />
                        </label>
                      </div>

                      <div className="pt-2 border-t border-divider space-y-2">
                        <label className="flex items-center justify-between text-[11px] text-ink-secondary cursor-pointer">
                          <span>خلفية خلف النص</span>
                          <input
                            type="checkbox"
                            checked={selectedLayer.bgEnabled}
                            onChange={(e) => updateLayer<TextLayer>(selectedLayer.id, { bgEnabled: e.target.checked })}
                            className="accent-[var(--brand-accent)]"
                          />
                        </label>
                        {selectedLayer.bgEnabled && (
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={selectedLayer.bgColor}
                              onChange={(e) => updateLayer<TextLayer>(selectedLayer.id, { bgColor: e.target.value })}
                              className="w-6 h-6 rounded cursor-pointer"
                            />
                            <input
                              type="range"
                              min={0.15}
                              max={1}
                              step={0.05}
                              value={selectedLayer.bgOpacity}
                              onChange={(e) => updateLayer<TextLayer>(selectedLayer.id, { bgOpacity: Number(e.target.value) })}
                              className="flex-1 accent-[var(--brand-accent)]"
                            />
                            <span className="text-[10px] font-mono text-ink-muted">
                              {Math.round(selectedLayer.bgOpacity * 100)}%
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {selectedLayer.type === 'divider' && (
                    <div className="grid grid-cols-2 gap-2 text-[10px] text-ink-secondary">
                      <label className="flex items-center gap-1.5 col-span-2">
                        <span>اللون</span>
                        <input
                          type="color"
                          value={selectedLayer.color}
                          onChange={(e) => updateLayer<DividerLayer>(selectedLayer.id, { color: e.target.value })}
                          className="w-6 h-6 rounded cursor-pointer"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span>الطول ({Math.round(selectedLayer.width * 100)}%)</span>
                        <input
                          type="range"
                          min={0.05}
                          max={0.95}
                          step={0.02}
                          value={selectedLayer.width}
                          onChange={(e) => updateLayer<DividerLayer>(selectedLayer.id, { width: Number(e.target.value) })}
                          className="w-full accent-[var(--brand-accent)]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span>السماكة ({selectedLayer.thickness}px)</span>
                        <input
                          type="range"
                          min={1}
                          max={20}
                          value={selectedLayer.thickness}
                          onChange={(e) => updateLayer<DividerLayer>(selectedLayer.id, { thickness: Number(e.target.value) })}
                          className="w-full accent-[var(--brand-accent)]"
                        />
                      </label>
                    </div>
                  )}

                  {selectedLayer.type === 'rect' && (
                    <div className="grid grid-cols-2 gap-2 text-[10px] text-ink-secondary">
                      <label className="flex items-center gap-1.5">
                        <span>التعبئة</span>
                        <input
                          type="color"
                          value={selectedLayer.color}
                          onChange={(e) => updateLayer<RectLayer>(selectedLayer.id, { color: e.target.value })}
                          className="w-6 h-6 rounded cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span>الحدود</span>
                        <input
                          type="color"
                          value={selectedLayer.borderColor}
                          onChange={(e) => updateLayer<RectLayer>(selectedLayer.id, { borderColor: e.target.value })}
                          className="w-6 h-6 rounded cursor-pointer"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span>العرض ({Math.round(selectedLayer.width * 100)}%)</span>
                        <input type="range" min={0.08} max={0.98} step={0.02} value={selectedLayer.width} onChange={(e) => updateLayer<RectLayer>(selectedLayer.id, { width: Number(e.target.value) })} className="w-full accent-[var(--brand-accent)]" />
                      </label>
                      <label className="space-y-0.5">
                        <span>الارتفاع ({Math.round(selectedLayer.height * 100)}%)</span>
                        <input type="range" min={0.04} max={0.95} step={0.02} value={selectedLayer.height} onChange={(e) => updateLayer<RectLayer>(selectedLayer.id, { height: Number(e.target.value) })} className="w-full accent-[var(--brand-accent)]" />
                      </label>
                      <label className="space-y-0.5">
                        <span>الشفافية ({Math.round(selectedLayer.opacity * 100)}%)</span>
                        <input type="range" min={0.05} max={1} step={0.05} value={selectedLayer.opacity} onChange={(e) => updateLayer<RectLayer>(selectedLayer.id, { opacity: Number(e.target.value) })} className="w-full accent-[var(--brand-accent)]" />
                      </label>
                      <label className="space-y-0.5">
                        <span>الحواف ({selectedLayer.radius}px)</span>
                        <input type="range" min={0} max={48} value={selectedLayer.radius} onChange={(e) => updateLayer<RectLayer>(selectedLayer.id, { radius: Number(e.target.value) })} className="w-full accent-[var(--brand-accent)]" />
                      </label>
                    </div>
                  )}

                  {selectedLayer.type === 'frame' && (
                    <div className="grid grid-cols-2 gap-2 text-[10px] text-ink-secondary">
                      <label className="flex items-center gap-1.5 col-span-2">
                        <span>لون الإطار</span>
                        <input
                          type="color"
                          value={selectedLayer.color}
                          onChange={(e) => updateLayer<FrameLayer>(selectedLayer.id, { color: e.target.value })}
                          className="w-6 h-6 rounded cursor-pointer"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span>الهامش ({selectedLayer.inset}px)</span>
                        <input type="range" min={8} max={90} value={selectedLayer.inset} onChange={(e) => updateLayer<FrameLayer>(selectedLayer.id, { inset: Number(e.target.value) })} className="w-full accent-[var(--brand-accent)]" />
                      </label>
                      <label className="space-y-0.5">
                        <span>السماكة ({selectedLayer.borderWidth}px)</span>
                        <input type="range" min={1} max={18} value={selectedLayer.borderWidth} onChange={(e) => updateLayer<FrameLayer>(selectedLayer.id, { borderWidth: Number(e.target.value) })} className="w-full accent-[var(--brand-accent)]" />
                      </label>
                    </div>
                  )}

                  {selectedLayer.type === 'logo' && (
                    <div className="space-y-2 text-[10px] text-ink-secondary">
                      <div className="flex gap-1.5">
                        {([
                          { id: 'white', label: 'أبيض' },
                          { id: 'ivory', label: 'عاجي' },
                          { id: 'black', label: 'أسود' },
                        ] as const).map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => updateLayer<LogoLayer>(selectedLayer.id, { variant: v.id })}
                            className={`flex-1 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                              selectedLayer.variant === v.id ? 'bg-accent text-white' : 'bg-canvas text-ink-secondary'
                            }`}
                          >
                            {v.label}
                          </button>
                        ))}
                      </div>
                      <label className="block space-y-0.5">
                        <span>حجم الشعار ({selectedLayer.size}px)</span>
                        <input type="range" min={32} max={180} value={selectedLayer.size} onChange={(e) => updateLayer<LogoLayer>(selectedLayer.id, { size: Number(e.target.value) })} className="w-full accent-[var(--brand-accent)]" />
                      </label>
                      <label className="block space-y-0.5">
                        <span>الشفافية ({Math.round(selectedLayer.opacity * 100)}%)</span>
                        <input type="range" min={0.15} max={1} step={0.05} value={selectedLayer.opacity} onChange={(e) => updateLayer<LogoLayer>(selectedLayer.id, { opacity: Number(e.target.value) })} className="w-full accent-[var(--brand-accent)]" />
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Simple Editorial Templates */}
          {activeTab === 'templates' && (
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: 'news', title: 'قالب خبر', desc: 'تدرّج سفلي + خط أزرق + عنوان بارز' },
                { id: 'article', title: 'غلاف مقال', desc: 'إطار أنيق + شعار المساحة + عنوان متوسط' },
                { id: 'poem', title: 'قالب قصيدة', desc: 'خط أميري دافئ مع إطار عاجي وشعار' },
                { id: 'quote', title: 'بطاقة اقتباس', desc: 'إطار وسطي داكن لاقتباس أو بيت شعر' },
                { id: 'clean', title: 'صورة صافية', desc: 'إزالة جميع النصوص والطبقات' },
              ] as const).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className="p-3 rounded-xl bg-surface-subtle hover:bg-accent-soft text-right space-y-1 cursor-pointer transition-colors"
                >
                  <p className="text-xs font-bold text-ink">{tpl.title}</p>
                  <p className="text-[10px] text-ink-muted leading-snug">{tpl.desc}</p>
                </button>
              ))}
            </div>
          )}

          {/* TAB 3: Light & Color Adjustments */}
          {activeTab === 'adjust' && (
            <div className="space-y-2.5">
              {[
                { label: 'السطوع / الإضاءة', key: 'brightness' as const, min: 50, max: 150 },
                { label: 'التباين', key: 'contrast' as const, min: 50, max: 150 },
                { label: 'التشبع اللوني', key: 'saturation' as const, min: 0, max: 200 },
                { label: 'الحرارة اللونية', key: 'warmth' as const, min: -50, max: 50 },
                { label: 'الظلال (Shadows)', key: 'shadows' as const, min: -50, max: 50 },
                { label: 'الإضاءات العالية', key: 'highlights' as const, min: -50, max: 50 },
                { label: 'الضبابية الناعمة', key: 'blur' as const, min: 0, max: 8 },
                { label: 'الشفافية', key: 'opacity' as const, min: 20, max: 100 },
              ].map((s) => (
                <label key={s.key} className="block space-y-0.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-ink-secondary">{s.label}</span>
                    <span className="font-mono tabular-nums text-ink-muted">{adj[s.key]}</span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    value={adj[s.key]}
                    onChange={(e) => updateAdj(s.key, Number(e.target.value))}
                    className="w-full accent-[var(--brand-accent)]"
                  />
                </label>
              ))}
            </div>
          )}

          {/* TAB 4: Crop / Rotate / Flip / Dimensions */}
          {activeTab === 'crop' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-ink-secondary">نسبة العرض إلى الارتفاع:</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {ASPECT_OPTIONS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        pushHistory();
                        setAspectId(a.id);
                      }}
                      className={`px-2 py-1.5 rounded-lg text-[10px] font-semibold cursor-pointer ${
                        aspectId === a.id ? 'bg-accent text-white' : 'bg-surface-subtle text-ink-secondary'
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-ink-secondary">التكبير (Zoom)</span>
                  <span className="font-mono text-ink-muted">{Math.round(adj.zoom * 100)}%</span>
                </div>
                <input type="range" min={1} max={2.8} step={0.05} value={adj.zoom} onChange={(e) => updateAdj('zoom', Number(e.target.value))} className="w-full accent-[var(--brand-accent)]" />
              </label>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-ink-secondary">
                <label className="space-y-0.5">
                  <span>تحريك أفقي</span>
                  <input type="range" min={-1} max={1} step={0.05} value={adj.panX} onChange={(e) => updateAdj('panX', Number(e.target.value))} className="w-full accent-[var(--brand-accent)]" />
                </label>
                <label className="space-y-0.5">
                  <span>تحريك عمودي</span>
                  <input type="range" min={-1} max={1} step={0.05} value={adj.panY} onChange={(e) => updateAdj('panY', Number(e.target.value))} className="w-full accent-[var(--brand-accent)]" />
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => { pushHistory(); updateAdj('rotate', (adj.rotate - 90 + 360) % 360); }} className="px-2.5 py-1.5 rounded-lg bg-surface-subtle text-[11px] text-ink inline-flex items-center gap-1 cursor-pointer">
                  <RotateCcw className="w-3.5 h-3.5" /><span>-90°</span>
                </button>
                <button type="button" onClick={() => { pushHistory(); updateAdj('rotate', (adj.rotate + 90) % 360); }} className="px-2.5 py-1.5 rounded-lg bg-surface-subtle text-[11px] text-ink inline-flex items-center gap-1 cursor-pointer">
                  <RotateCw className="w-3.5 h-3.5" /><span>+90°</span>
                </button>
                <button type="button" onClick={() => { pushHistory(); updateAdj('flipX', !adj.flipX); }} className={`px-2.5 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer ${adj.flipX ? 'bg-accent text-white' : 'bg-surface-subtle text-ink'}`}>
                  <FlipHorizontal className="w-3.5 h-3.5" /><span>عكس أفقي</span>
                </button>
                <button type="button" onClick={() => { pushHistory(); updateAdj('flipY', !adj.flipY); }} className={`px-2.5 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer ${adj.flipY ? 'bg-accent text-white' : 'bg-surface-subtle text-ink'}`}>
                  <FlipVertical className="w-3.5 h-3.5" /><span>عكس عمودي</span>
                </button>
              </div>
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-ink-secondary">عرض التصدير (px)</span>
                  <span className="font-mono text-ink-muted">{outputWidth}px</span>
                </div>
                <input type="range" min={640} max={1920} step={80} value={outputWidth} onChange={(e) => setOutputWidth(Number(e.target.value))} className="w-full accent-[var(--brand-accent)]" />
              </label>
            </div>
          )}

          {/* TAB 5: Color/Gradient Overlay */}
          {activeTab === 'overlay' && (
            <div className="space-y-3">
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-ink-secondary">قوة الطبقة اللونية</span>
                  <span className="font-mono text-ink-muted">{Math.round(adj.overlayOpacity * 100)}%</span>
                </div>
                <input type="range" min={0} max={0.85} step={0.02} value={adj.overlayOpacity} onChange={(e) => updateAdj('overlayOpacity', Number(e.target.value))} className="w-full accent-[var(--brand-accent)]" />
              </label>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-[11px] text-ink-secondary">
                  <span>اللون:</span>
                  <input type="color" value={adj.overlayColor.startsWith('#') ? adj.overlayColor : '#0B1220'} onChange={(e) => updateAdj('overlayColor', e.target.value)} className="w-7 h-7 rounded cursor-pointer" />
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer">
                  <input type="checkbox" checked={adj.gradientEnabled} onChange={(e) => updateAdj('gradientEnabled', e.target.checked)} className="accent-[var(--brand-accent)]" />
                  <span>تدرّج لوني</span>
                </label>
              </div>
              {adj.gradientEnabled && (
                <label className="flex items-center gap-2 text-[11px] text-ink-secondary">
                  <span>لون نهاية التدرّج:</span>
                  <input type="color" value={adj.gradientColorEnd.startsWith('#') ? adj.gradientColorEnd : '#060A14'} onChange={(e) => updateAdj('gradientColorEnd', e.target.value)} className="w-7 h-7 rounded cursor-pointer" />
                </label>
              )}
            </div>
          )}

          {/* Save Footer */}
          <div className="pt-3 mt-auto border-t border-divider space-y-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] text-ink-muted">اسم النسخة المصممة (لا يستبدل الأصل):</span>
              <input
                type="text"
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-subtle hairline text-xs text-ink outline-none focus:border-accent"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving || corsBlocked || !loadedImg}
                onClick={() => void handleSave(true)}
                className="flex-1 min-h-[38px] px-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{saving ? 'جارٍ الحفظ...' : 'اعتماد وحفظ كنسخة'}</span>
              </button>
              <button
                type="button"
                disabled={saving || corsBlocked || !loadedImg}
                onClick={() => void handleSave(false)}
                className="min-h-[38px] px-3 rounded-xl bg-surface-subtle hairline text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
              >
                حفظ دون اعتماد
              </button>
              <button
                type="button"
                disabled={corsBlocked || !loadedImg}
                onClick={handleDownload}
                aria-label="تنزيل الصورة المصممة"
                className="min-h-[38px] px-3 rounded-xl bg-surface-subtle hairline text-xs text-ink inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
