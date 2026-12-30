/**
 * Pure, shared media & text sanitizer for ALMASAHA NEWS.
 * Ensures readers NEVER see raw HTML tags, JSON image blobs, Markdown image syntax,
 * or bare long image URLs inside news cards, headers, summaries, or article bodies.
 *
 * Also extracts valid http(s) image URLs that may have been accidentally stored inside
 * imageUrl/body as HTML <img src="...">, JSON {"url":...}, or Markdown ![alt](url).
 */

const BLOCKED_MEDIA_EXT_RE = /\.(mp3|mp4|webm|mov|wav|ogg|m3u8|svg|ico)(\?|$)/i;
const TRACKER_RE = /(pixel|tracker|spacer|1x1|blank\.gif|avatar-default)/i;
const BARE_IMAGE_URL_RE = /https?:\/\/[^\s<>"')\]]+\.(?:jpe?g|png|webp|avif|gif)(?:\?[^\s<>"')\]]*)?/gi;
const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/gi;
const HTML_IMG_TAG_RE = /<img\b[^>]*\bsrc=["']?(https?:\/\/[^"'\s>]+)["']?[^>]*\/?>/gi;
const LONG_URL_LINE_RE = /^https?:\/\/\S{45,}$/i;

export interface ExtractedImageInfo {
  url: string;
  alt: string | null;
}

export function isValidHttpImageUrl(raw: string | null | undefined): string | null {
  const s = (raw || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.hostname.length < 3 || !u.hostname.includes('.')) return null;
    const p = u.pathname.toLowerCase();
    if (BLOCKED_MEDIA_EXT_RE.test(p)) return null;
    if (TRACKER_RE.test(p)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Extracts a usable image URL from raw string values that may contain:
 * - A direct http(s) URL
 * - JSON object/array string (e.g. `{"url":"https://..."}` or `[{"src":"..."}]`)
 * - HTML `<img src="https://...">`
 * - Markdown `![alt](https://...)`
 * - Text embedding an image URL
 */
export function extractImageFromRawString(raw: string | null | undefined): ExtractedImageInfo | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Direct URL fast-path
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    const valid = isValidHttpImageUrl(trimmed);
    return valid ? { url: valid, alt: null } : null;
  }

  // 2. JSON string object/array
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const found = findImageUrlInObject(parsed);
      if (found) return found;
    } catch {
      // Fall through to regex extraction
    }
  }

  // 3. HTML <img src="...">
  const imgMatch = /<img\b[^>]*\bsrc=["']?(https?:\/\/[^"'\s>]+)["']?[^>]*>/i.exec(trimmed);
  if (imgMatch?.[1]) {
    const valid = isValidHttpImageUrl(decodeBasicHtmlEntities(imgMatch[1]));
    if (valid) {
      const altMatch = /\balt=["']([^"']+)["']/i.exec(imgMatch[0]);
      return { url: valid, alt: altMatch?.[1]?.trim() || null };
    }
  }

  // 4. Markdown ![alt](url)
  const mdMatch = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/i.exec(trimmed);
  if (mdMatch?.[2]) {
    const valid = isValidHttpImageUrl(mdMatch[2]);
    if (valid) {
      return { url: valid, alt: mdMatch[1]?.trim() || null };
    }
  }

  // 5. Bare image URL inside mixed string
  BARE_IMAGE_URL_RE.lastIndex = 0;
  const bareMatch = BARE_IMAGE_URL_RE.exec(trimmed);
  if (bareMatch?.[0]) {
    const valid = isValidHttpImageUrl(bareMatch[0]);
    if (valid) return { url: valid, alt: null };
  }

  return null;
}

function findImageUrlInObject(node: unknown, depth = 0): ExtractedImageInfo | null {
  if (depth > 4 || node == null) return null;
  if (typeof node === 'string') {
    const valid = isValidHttpImageUrl(node);
    return valid ? { url: valid, alt: null } : null;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findImageUrlInObject(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const alt =
      typeof obj.alt === 'string' && obj.alt.trim()
        ? obj.alt.trim()
        : typeof obj.caption === 'string' && obj.caption.trim()
        ? obj.caption.trim()
        : null;
    for (const key of ['url', 'src', 'imageUrl', 'image', 'thumbnailUrl', 'secure_url', 'href', 'contentUrl']) {
      if (typeof obj[key] === 'string') {
        const valid = isValidHttpImageUrl(obj[key] as string);
        if (valid) return { url: valid, alt };
      }
    }
    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') {
        const found = findImageUrlInObject(val, depth + 1);
        if (found) return found;
      }
    }
  }
  return null;
}

export function sanitizeNewsImageUrl(raw: string | null | undefined): string | null {
  return extractImageFromRawString(raw)?.url ?? null;
}

export interface CanonicalNewsCover {
  url: string | null;
  fallbackSvgUrl: string;
  source: 'custom' | 'photo' | 'fallback';
}

const SAFE_RASTER_DATA_URL_RE = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_INTERNAL_COVER_ROUTE_RE = /^\/api\/news\/[^/?#]+\/cover(?:\?[^#\s]*)?$/i;

export function isValidCanonicalCoverUrl(raw: string | null | undefined): string | null {
  const s = (raw || '').trim();
  if (!s) return null;
  if (SAFE_INTERNAL_COVER_ROUTE_RE.test(s)) {
    return s;
  }
  if (SAFE_RASTER_DATA_URL_RE.test(s) && s.length <= 3_500_000) {
    return s;
  }
  return sanitizeNewsImageUrl(s);
}

/**
 * Single source of truth for news covers across Admin, Public cards, detail views, and OG tags.
 * Order: custom non-SVG coverUrl (incl. saved raster data:image or /api/news/<slug>/cover)
 *        -> sanitized source imageUrl -> unified ALMASAHA branded SVG plate.
 */
export function resolveCanonicalNewsCover(item: {
  slug?: string | null;
  coverUrl?: string | null;
  imageUrl?: string | null;
}): CanonicalNewsCover {
  const safeSlug = encodeURIComponent((item.slug || 'news').trim() || 'news');
  const fallbackSvgUrl = `/api/news/${safeSlug}/cover.svg`;

  const customCover = isValidCanonicalCoverUrl(item.coverUrl);
  if (customCover && !/^\/api\/news\/[^/]+\/cover\.svg$/i.test(customCover)) {
    return { url: customCover, fallbackSvgUrl, source: 'custom' };
  }

  const photoUrl = sanitizeNewsImageUrl(item.imageUrl);
  if (photoUrl) {
    return { url: photoUrl, fallbackSvgUrl, source: 'photo' };
  }

  return { url: null, fallbackSvgUrl, source: 'fallback' };
}

function decodeBasicHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

/**
 * Strips raw HTML tags, JSON image payloads, Markdown image syntax, and bare long image URLs
 * from visible text fields (title, summary, body), while also returning any rescued images.
 */
export function sanitizeNewsTextAndExtractMedia(rawText: string | null | undefined): {
  cleanText: string;
  extractedImages: ExtractedImageInfo[];
} {
  const extractedImages: ExtractedImageInfo[] = [];
  const seen = new Set<string>();
  const pushImg = (info: ExtractedImageInfo | null) => {
    if (!info) return;
    if (seen.has(info.url)) return;
    seen.add(info.url);
    extractedImages.push(info);
  };

  if (!rawText || typeof rawText !== 'string') {
    return { cleanText: '', extractedImages };
  }

  let text = rawText;

  // Rescue and remove HTML <img ...> tags
  text = text.replace(HTML_IMG_TAG_RE, (full, src: string) => {
    const valid = isValidHttpImageUrl(decodeBasicHtmlEntities(src));
    if (valid) {
      const altMatch = /\balt=["']([^"']+)["']/i.exec(full);
      pushImg({ url: valid, alt: altMatch?.[1]?.trim() || null });
    }
    return '\n';
  });

  // Rescue and remove Markdown ![alt](url)
  text = text.replace(MARKDOWN_IMAGE_RE, (_full, alt: string, url: string) => {
    const valid = isValidHttpImageUrl(url);
    if (valid) pushImg({ url: valid, alt: alt?.trim() || null });
    return '\n';
  });

  // Rescue and remove standalone JSON image blobs on their own lines
  text = text
    .split('\n')
    .map((line) => {
      const t = line.trim();
      if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
        if (/(url|src|image|thumbnail|contentUrl|https?:\/\/)/i.test(t)) {
          const found = extractImageFromRawString(t);
          if (found) {
            pushImg(found);
            return '';
          }
          // Strip obviously technical JSON blob containing media keys
          if (/"(image|imageUrl|thumbnailUrl|src|url|mime|width|height)"\s*:/.test(t)) {
            return '';
          }
        }
      }
      return line;
    })
    .join('\n');

  // Remove script/style/iframe/noscript/object/embed tags completely
  text = text
    .replace(/<(?:script|style|noscript|svg|iframe|object|embed)\b[\s\S]*?<\/(?:script|style|noscript|svg|iframe|object|embed)>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  // Convert remaining structural HTML tags into clean line breaks, then strip residual tags
  text = text
    .replace(/<\/?(?:p|div|section|article|blockquote|li|br|figure|figcaption)\b[^>]*\/?>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ');

  text = decodeBasicHtmlEntities(text);

  // Rescue & remove bare image URLs from visible text
  text = text.replace(BARE_IMAGE_URL_RE, (match) => {
    const valid = isValidHttpImageUrl(match);
    if (valid) pushImg({ url: valid, alt: null });
    return ' ';
  });

  // Remove markdown links whose label is a raw URL or lines consisting solely of a long URL
  text = text
    .replace(/\[(https?:\/\/[^\]]+)\]\((https?:\/\/[^)]+)\)/gi, ' ')
    .split('\n')
    .map((line) => (LONG_URL_LINE_RE.test(line.trim()) ? '' : line))
    .join('\n');

  // Collapse whitespace cleanly while preserving paragraph breaks and ## subheadings
  const cleanText = text
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter((b) => b.length > 0 && !/^(?:\{\}|null|undefined|\[object Object\])$/i.test(b))
    .join('\n\n')
    .trim();

  return { cleanText, extractedImages };
}

export function sanitizeNewsPlainText(rawText: string | null | undefined, maxChars?: number): string {
  const clean = sanitizeNewsTextAndExtractMedia(rawText).cleanText;
  if (typeof maxChars === 'number' && maxChars > 0 && clean.length > maxChars) {
    return `${clean.slice(0, maxChars).trimEnd()}…`;
  }
  return clean;
}

/**
 * Checks if a text string contains suspicious raw media markup/URLs that should never appear as reader copy.
 */
export function containsRawMediaMarkup(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return (
    /<img\b/i.test(raw) ||
    /!\[[^\]]*\]\(https?:\/\//i.test(raw) ||
    /<\/?(?:div|span|figure|iframe|script|style)\b/i.test(raw) ||
    /^\s*\{[\s\S]*"(?:url|src|imageUrl|image)"\s*:/i.test(raw) ||
    /https?:\/\/\S+\.(?:jpe?g|png|webp|avif|gif)(?:\?\S*)?/i.test(raw)
  );
}
