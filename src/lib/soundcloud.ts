import {
  buildSoundCloudWidgetUrl,
  extractSoundCloudEmbedUrl,
  isSoundCloudUrl,
} from './mediaMeta';

export interface SoundCloudResolvedTrack {
  ok: boolean;
  playable: boolean;
  inputUrl: string;
  /** Official SoundCloud API track URL (or canonical SoundCloud page URL) for widget loading */
  widgetTargetUrl?: string;
  /** Full privacy-friendly official SoundCloud Widget iframe src (visual=false, show_artwork=false) */
  widgetUrl?: string;
  /** Original author/profile URL returned by SoundCloud oEmbed */
  authorUrl?: string;
  title?: string;
  authorName?: string;
  description?: string;
  thumbnailUrl?: string;
  /** User-facing Arabic message when resolution or embedding fails */
  error?: string;
}

export interface SCWidgetInstance {
  load: (
    url: string,
    options?: {
      auto_play?: boolean;
      visual?: boolean;
      show_artwork?: boolean;
      hide_related?: boolean;
      show_comments?: boolean;
      show_user?: boolean;
      show_reposts?: boolean;
      show_teaser?: boolean;
      buying?: boolean;
      liking?: boolean;
      sharing?: boolean;
      download?: boolean;
      callback?: () => void;
    }
  ) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seekTo: (milliseconds: number) => void;
  setVolume: (volumePercent: number) => void;
  getVolume: (callback: (volume: number) => void) => void;
  getDuration: (callback: (durationMs: number) => void) => void;
  getPosition: (callback: (positionMs: number) => void) => void;
  isPaused: (callback: (paused: boolean) => void) => void;
  bind: (eventName: string, listener: (data?: unknown) => void) => void;
  unbind: (eventName: string) => void;
}

export interface SCGlobal {
  Widget: {
    (element: HTMLIFrameElement | string): SCWidgetInstance;
    Events: {
      READY: string;
      PLAY: string;
      PAUSE: string;
      FINISH: string;
      PLAY_PROGRESS: string;
      SEEK: string;
      ERROR: string;
    };
  };
}

declare global {
  interface Window {
    SC?: SCGlobal;
  }
}

const resolvedCache = new Map<string, SoundCloudResolvedTrack>();
let widgetApiPromise: Promise<SCGlobal | null> | null = null;

function cleanOEmbedTitle(rawTitle: string | undefined, authorName: string | undefined): string | undefined {
  if (!rawTitle) return undefined;
  const trimmed = rawTitle.trim();
  if (!trimmed) return undefined;
  if (authorName?.trim()) {
    const suffix = ` by ${authorName.trim()}`;
    if (trimmed.endsWith(suffix)) {
      const stripped = trimmed.slice(0, -suffix.length).trim();
      if (stripped) return stripped;
    }
  }
  return trimmed;
}

/**
 * Extracts the official track/resource `url` query parameter from SoundCloud oEmbed iframe HTML.
 * For example: `https://api.soundcloud.com/tracks/153125802`
 */
export function extractSoundCloudWidgetTargetUrl(rawUrlOrHtml?: string | null): string | null {
  if (!rawUrlOrHtml) return null;
  try {
    const parsed = new URL(rawUrlOrHtml.trim());
    const target = parsed.searchParams.get('url');
    if (target && (target.startsWith('https://api.soundcloud.com/') || target.startsWith('https://soundcloud.com/'))) {
      return target;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves any SoundCloud URL (including short `on.soundcloud.com/...` links)
 * using SoundCloud's official public oEmbed endpoint (CORS enabled, no API key required).
 * Never extracts unauthorized audio streams or scrapes private pages.
 */
export async function resolveSoundCloudTrack(
  rawUrl: string,
  options?: { color?: string; timeoutMs?: number; skipCache?: boolean }
): Promise<SoundCloudResolvedTrack> {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || !isSoundCloudUrl(trimmed)) {
    return {
      ok: false,
      playable: false,
      inputUrl: trimmed,
      error: 'الرابط المدخل ليس رابط SoundCloud صالحاً.',
    };
  }

  // If the admin pasted a w.soundcloud.com/player/?url=... embed URL directly, unwrap its target
  let oembedQueryUrl = trimmed;
  if (trimmed.includes('w.soundcloud.com/player')) {
    const inner = extractSoundCloudWidgetTargetUrl(trimmed);
    if (inner) {
      oembedQueryUrl = inner;
    }
  }

  if (!options?.skipCache && resolvedCache.has(oembedQueryUrl)) {
    const cached = resolvedCache.get(oembedQueryUrl)!;
    if (cached.ok && cached.widgetTargetUrl && options?.color) {
      return {
        ...cached,
        widgetUrl: buildSoundCloudWidgetUrl(cached.widgetTargetUrl, {
          color: options.color,
          autoPlay: false,
        }),
      };
    }
    return cached;
  }

  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 10000;
  const timer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(oembedQueryUrl)}`;
    const res = await fetch(endpoint, { signal: controller.signal });

    if (res.status === 404) {
      const fail: SoundCloudResolvedTrack = {
        ok: false,
        playable: false,
        inputUrl: trimmed,
        error: 'تعذّر العثور على هذا العمل في SoundCloud أو أنه خاص/محذوف. يمكنك فتح المصدر الأصلي للتحقق.',
      };
      resolvedCache.set(oembedQueryUrl, fail);
      return fail;
    }

    if (res.status === 403 || res.status === 401) {
      const fail: SoundCloudResolvedTrack = {
        ok: false,
        playable: false,
        inputUrl: trimmed,
        error: 'صاحب العمل أو منصة SoundCloud يمنع التشغيل والتضمين الخارجي لهذا المقطع.',
      };
      resolvedCache.set(oembedQueryUrl, fail);
      return fail;
    }

    if (!res.ok) {
      return {
        ok: false,
        playable: false,
        inputUrl: trimmed,
        error: 'تعذّر التحقق من رابط SoundCloud حالياً. تحقق من اتصال الشبكة أو أعد المحاولة.',
      };
    }

    const data = (await res.json()) as Record<string, unknown>;
    const rawHtml = typeof data.html === 'string' ? data.html : '';
    const embedSrc = extractSoundCloudEmbedUrl(rawHtml);
    const widgetTargetUrl = extractSoundCloudWidgetTargetUrl(embedSrc) || (trimmed.includes('on.soundcloud.com') ? undefined : trimmed);
    const authorName =
      typeof data.author_name === 'string' && data.author_name.trim()
        ? data.author_name.trim()
        : undefined;
    const authorUrl =
      typeof data.author_url === 'string' && data.author_url.trim()
        ? data.author_url.trim()
        : undefined;
    const rawTitle = typeof data.title === 'string' ? data.title.trim() : undefined;
    const title = cleanOEmbedTitle(rawTitle, authorName);
    const description =
      typeof data.description === 'string' && data.description.trim()
        ? data.description.trim()
        : undefined;
    const thumbnailUrl =
      typeof data.thumbnail_url === 'string' && data.thumbnail_url.trim()
        ? data.thumbnail_url.trim()
        : undefined;

    if (!embedSrc || !widgetTargetUrl) {
      const fail: SoundCloudResolvedTrack = {
        ok: false,
        playable: false,
        inputUrl: trimmed,
        title,
        authorName,
        authorUrl,
        description,
        thumbnailUrl,
        error: 'لا يتيح هذا العمل في SoundCloud مشغّل تضمين رسمياً قابلاً للتشغيل خارج المنصة.',
      };
      resolvedCache.set(oembedQueryUrl, fail);
      return fail;
    }

    const result: SoundCloudResolvedTrack = {
      ok: true,
      playable: true,
      inputUrl: trimmed,
      widgetTargetUrl,
      widgetUrl: buildSoundCloudWidgetUrl(widgetTargetUrl, {
        color: options?.color,
        autoPlay: false,
      }),
      authorUrl,
      title,
      authorName,
      description,
      thumbnailUrl,
    };
    resolvedCache.set(oembedQueryUrl, result);
    return result;
  } catch {
    return {
      ok: false,
      playable: false,
      inputUrl: trimmed,
      error: 'تعذّر الاتصال بخدمة SoundCloud الرسمية للتحقق من الرابط. تحقق من اتصال الشبكة ثم أعد المحاولة.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Dynamically loads SoundCloud's official Widget Player API script (`w.soundcloud.com/player/api.js`) once.
 */
export function loadSoundCloudWidgetApi(): Promise<SCGlobal | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.SC?.Widget) {
    return Promise.resolve(window.SC);
  }
  if (widgetApiPromise) {
    return widgetApiPromise;
  }

  widgetApiPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://w.soundcloud.com/player/api.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(window.SC ?? null));
      existing.addEventListener('error', () => {
        widgetApiPromise = null;
        resolve(null);
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://w.soundcloud.com/player/api.js';
    script.async = true;
    script.onload = () => resolve(window.SC ?? null);
    script.onerror = () => {
      widgetApiPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return widgetApiPromise;
}
