/**
 * Auto-discovery registry for the 8 static ALMASAHA audio player logos.
 *
 * Users simply drop up to 8 static images (.png, .jpg, .jpeg, .webp, .svg)
 * into `src/assets/player-logos/` — Vite discovers them automatically in natural
 * filename order (e.g. `01.png` .. `08.png` or `logo-1.svg` .. `logo-8.svg`).
 * No GIFs or videos are required: each logo receives its own distinct
 * programmatic CSS + SVG acoustic motion choreography.
 */

export type PlayerLogoId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const DEFAULT_PLAYER_LOGO_ID: PlayerLogoId = 1;

export const PLAYER_LOGO_IDS: readonly PlayerLogoId[] = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export interface PlayerLogoDefinition {
  id: PlayerLogoId;
  code: string;
  label: string;
  motionName: string;
  motionDescription: string;
  animationClass: string;
  waveVariant:
    | 'ripple'
    | 'liquid'
    | 'strings'
    | 'breath'
    | 'spectrum-stream'
    | 'echo'
    | 'maqam'
    | 'shimmer';
  /** Auto-discovered custom static image URL from src/assets/player-logos/ */
  imageUrl: string | null;
  /** Original filename when auto-discovered */
  fileName: string | null;
  /** True when loaded from a user-uploaded file in src/assets/player-logos/ */
  isCustomUploaded: boolean;
  /** Safe fallback symbol when the slot image has not been uploaded yet */
  fallbackLightUrl: string;
  fallbackDarkUrl: string;
}

const MOTION_PRESETS: readonly Omit<
  PlayerLogoDefinition,
  'imageUrl' | 'fileName' | 'isCustomUploaded' | 'fallbackLightUrl' | 'fallbackDarkUrl'
>[] = [
  {
    id: 1,
    code: '01',
    label: 'شعار 1',
    motionName: 'نبض الموجة الأفقية',
    motionDescription: 'تموّج أفقي ناعم تتبعه حلقات صوتية متوسعة بتردد هادئ.',
    animationClass: 'almasaha-logo-motion-1',
    waveVariant: 'ripple',
  },
  {
    id: 2,
    code: '02',
    label: 'شعار 2',
    motionName: 'تموّج الحبر الصوتي',
    motionDescription: 'انسياب عضوي يشبه تموّج الماء مع شريط موجة جيبية متمايل.',
    animationClass: 'almasaha-logo-motion-2',
    waveVariant: 'liquid',
  },
  {
    id: 3,
    code: '03',
    label: 'شعار 3',
    motionName: 'رنين الأوتار',
    motionDescription: 'اهتزاز دقيق يحاكي رنين الوتر مع أقواس تذبذب جانبية.',
    animationClass: 'almasaha-logo-motion-3',
    waveVariant: 'strings',
  },
  {
    id: 4,
    code: '04',
    label: 'شعار 4',
    motionName: 'تنفّس الأفق',
    motionDescription: 'ارتفاع وهبوط بطيء متزن مع هالة صوتية متنامية برفق.',
    animationClass: 'almasaha-logo-motion-4',
    waveVariant: 'breath',
  },
  {
    id: 5,
    code: '05',
    label: 'شعار 5',
    motionName: 'تدفّق الترددات',
    motionDescription: 'انزلاق مائل انسيابي فوق موجة ترددات متحركة أسفل الشعار.',
    animationClass: 'almasaha-logo-motion-5',
    waveVariant: 'spectrum-stream',
  },
  {
    id: 6,
    code: '06',
    label: 'شعار 6',
    motionName: 'أصداء الدائرة',
    motionDescription: 'طفو متناغم مع أصداء صوتية دائرية متتابعة الأطوار.',
    animationClass: 'almasaha-logo-motion-6',
    waveVariant: 'echo',
  },
  {
    id: 7,
    code: '07',
    label: 'شعار 7',
    motionName: 'توازن المقام',
    motionDescription: 'تمايل موسيقي مزدوج الإيقاع مستلهم من نبض المقام الشرقي.',
    animationClass: 'almasaha-logo-motion-7',
    waveVariant: 'maqam',
  },
  {
    id: 8,
    code: '08',
    label: 'شعار 8',
    motionName: 'وميض الطيف',
    motionDescription: 'انسياب ثلاثي الإيقاع تحيط به نقاط طيف صوتية متتابعة.',
    animationClass: 'almasaha-logo-motion-8',
    waveVariant: 'shimmer',
  },
];

// Vite eagerly bundles static images placed in src/assets/player-logos/
const discoveredModules = import.meta.glob<{ default: string }>(
  '/src/assets/player-logos/*.{png,jpg,jpeg,webp,svg,PNG,JPG,JPEG,WEBP,SVG}',
  { eager: true }
);

function extractFileName(filePath: string): string {
  const parts = filePath.split('/');
  return parts[parts.length - 1] || filePath;
}

const sortedDiscoveredFiles = Object.entries(discoveredModules)
  .map(([filePath, mod]) => ({
    filePath,
    fileName: extractFileName(filePath),
    url: typeof mod?.default === 'string' ? mod.default : '',
  }))
  .filter((entry) => Boolean(entry.url))
  .sort((a, b) =>
    a.fileName.localeCompare(b.fileName, undefined, { numeric: true, sensitivity: 'base' })
  );

export const PLAYER_LOGOS: readonly PlayerLogoDefinition[] = MOTION_PRESETS.map((preset, index) => {
  const discovered = sortedDiscoveredFiles[index];
  return {
    ...preset,
    imageUrl: discovered?.url ?? null,
    fileName: discovered?.fileName ?? null,
    isCustomUploaded: Boolean(discovered?.url),
    fallbackLightUrl: '/almasaha-symbol-black.svg',
    fallbackDarkUrl: '/almasaha-symbol-white.svg',
  };
});

export function getDiscoveredCustomLogosCount(): number {
  return Math.min(sortedDiscoveredFiles.length, 8);
}

export function normalizePlayerLogoId(value: unknown): PlayerLogoId {
  const n = Number(value);
  if (Number.isInteger(n) && n >= 1 && n <= 8) {
    return n as PlayerLogoId;
  }
  return DEFAULT_PLAYER_LOGO_ID;
}

export function getPlayerLogoById(value: unknown): PlayerLogoDefinition {
  const id = normalizePlayerLogoId(value);
  return PLAYER_LOGOS.find((item) => item.id === id) ?? PLAYER_LOGOS[0];
}
