import type { ArticleBlock, ArticleSourceItem } from '../types/database';

export type InlineSegment =
  | { type: 'text'; value: string }
  | {
      type: 'link';
      label: string;
      url: string;
      openInNewTab: boolean;
      start: number;
      end: number;
    };

export interface ExtractedInlineLink {
  label: string;
  url: string;
  openInNewTab: boolean;
  start: number;
  end: number;
}

const DISALLOWED_SCHEMES = /^\s*(javascript|vbscript|data|file|blob):/i;
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

/**
 * Validates and normalizes an article hyperlink URL.
 * Supports:
 * - http:// and https:// (including very long URLs and Arabic/Unicode IRIs)
 * - mailto:
 * - internal site-relative paths starting with a single "/"
 * Strictly rejects javascript:, vbscript:, data:, file:, blob:, and protocol-relative "//".
 */
export function sanitizeArticleLinkUrl(raw: string | undefined | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (CONTROL_CHARS.test(trimmed)) return null;
  if (DISALLOWED_SCHEMES.test(trimmed)) return null;

  // Reject protocol-relative URLs like "//evil.com"
  if (trimmed.startsWith('//')) return null;

  // Allow safe internal relative paths starting with "/"
  if (trimmed.startsWith('/')) {
    try {
      const parsed = new URL(trimmed, 'https://almasaha.local');
      if (parsed.origin !== 'https://almasaha.local') return null;
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return null;
    }
  }

  // Allow mailto:
  if (/^mailto:/i.test(trimmed)) {
    const rest = trimmed.slice('mailto:'.length).trim();
    if (!rest || !rest.includes('@')) return null;
    return `mailto:${rest}`;
  }

  // Must start explicitly with http:// or https://
  if (!/^https?:\/\//i.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    // Preserve original trimmed URL if valid so Arabic/Unicode characters remain readable
    return trimmed;
  } catch {
    return null;
  }
}

export function isInternalRelativeLink(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//');
}

export function isValidArticleLinkUrl(raw: string | undefined | null): boolean {
  return sanitizeArticleLinkUrl(raw) !== null;
}

export function getArticleLinkValidationError(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'يرجى إدخال الرابط.';
  if (DISALLOWED_SCHEMES.test(trimmed)) {
    return 'نوع الرابط غير مسموح لأسباب أمنية.';
  }
  if (!sanitizeArticleLinkUrl(trimmed)) {
    return 'صيغة الرابط غير صالحة. استخدم رابطاً يبدأ بـ https:// أو http:// أو مساراً داخلياً يبدأ بـ /.';
  }
  return null;
}

/**
 * Formats an inline link using safe Markdown syntax:
 * - [label](url "blank") when explicitly opening in a new tab
 * - [label](url "same") when explicitly opening in the same tab
 */
export function formatInlineLink(label: string, url: string, openInNewTab: boolean): string {
  const cleanLabel = label.trim().replace(/[\[\]]/g, '');
  const cleanUrl = sanitizeArticleLinkUrl(url) ?? url.trim();
  const mode = openInNewTab ? 'blank' : 'same';
  return `[${cleanLabel}](${cleanUrl} "${mode}")`;
}

/**
 * Parses Markdown inline links inside plain text with balanced-parenthesis URL support.
 * Accepts:
 * - [text](url)
 * - [text](url "blank")
 * - [text](url "same")
 * Any link with an unsafe or invalid URL falls back to plain text.
 */
export function parseInlineLinks(input: string | undefined | null): InlineSegment[] {
  const text = typeof input === 'string' ? input : '';
  if (!text) return [];

  const segments: InlineSegment[] = [];
  let cursor = 0;
  let i = 0;

  while (i < text.length) {
    if (text[i] === '[') {
      const closeBracket = findClosingBracket(text, i);
      if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
        const parsedDest = parseLinkDestination(text, closeBracket + 2);
        if (parsedDest) {
          const rawLabel = text.slice(i + 1, closeBracket);
          const safeUrl = sanitizeArticleLinkUrl(parsedDest.url);
          if (rawLabel.trim().length > 0 && safeUrl) {
            if (i > cursor) {
              segments.push({ type: 'text', value: text.slice(cursor, i) });
            }
            const openInNewTab =
              parsedDest.mode === 'blank'
                ? true
                : parsedDest.mode === 'same'
                ? false
                : !isInternalRelativeLink(safeUrl);

            segments.push({
              type: 'link',
              label: rawLabel,
              url: safeUrl,
              openInNewTab,
              start: i,
              end: parsedDest.endIndex,
            });
            i = parsedDest.endIndex;
            cursor = i;
            continue;
          }
        }
      }
    }
    i += 1;
  }

  if (cursor < text.length) {
    segments.push({ type: 'text', value: text.slice(cursor) });
  }

  return segments;
}

function findClosingBracket(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n') return -1;
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parseLinkDestination(
  text: string,
  startIdx: number
): { url: string; mode: 'blank' | 'same' | null; endIndex: number } | null {
  let i = startIdx;
  while (i < text.length && text[i] === ' ') i += 1;
  if (i >= text.length) return null;

  let parenDepth = 0;
  const urlStart = i;
  let urlEnd = -1;

  while (i < text.length) {
    const ch = text[i];
    if (ch === '\n' || ch === '\r') return null;

    if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      if (parenDepth === 0) {
        urlEnd = i;
        return {
          url: text.slice(urlStart, urlEnd).trim(),
          mode: null,
          endIndex: i + 1,
        };
      }
      parenDepth -= 1;
    } else if (ch === ' ' && parenDepth === 0) {
      urlEnd = i;
      break;
    }
    i += 1;
  }

  if (urlEnd === -1) return null;

  const url = text.slice(urlStart, urlEnd).trim();
  while (i < text.length && text[i] === ' ') i += 1;

  let mode: 'blank' | 'same' | null = null;
  if (text[i] === '"') {
    const closeQuote = text.indexOf('"', i + 1);
    if (closeQuote === -1) return null;
    const rawMode = text.slice(i + 1, closeQuote).trim().toLowerCase();
    if (rawMode === 'blank') mode = 'blank';
    else if (rawMode === 'same') mode = 'same';
    i = closeQuote + 1;
  } else {
    return null;
  }

  while (i < text.length && text[i] === ' ') i += 1;
  if (text[i] !== ')') return null;

  return { url, mode, endIndex: i + 1 };
}

export function extractInlineLinks(text: string | undefined | null): ExtractedInlineLink[] {
  return parseInlineLinks(text)
    .filter((seg): seg is Extract<InlineSegment, { type: 'link' }> => seg.type === 'link')
    .map(({ label, url, openInNewTab, start, end }) => ({
      label,
      url,
      openInNewTab,
      start,
      end,
    }));
}

export function insertLinkAtSelection(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  label: string,
  url: string,
  openInNewTab: boolean
): string {
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));
  const token = formatInlineLink(label, url, openInNewTab);
  return `${text.slice(0, safeStart)}${token}${text.slice(safeEnd)}`;
}

export function replaceLinkInText(
  text: string,
  start: number,
  end: number,
  label: string,
  url: string,
  openInNewTab: boolean
): string {
  const safeStart = Math.max(0, Math.min(start, text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, text.length));
  const token = formatInlineLink(label, url, openInNewTab);
  return `${text.slice(0, safeStart)}${token}${text.slice(safeEnd)}`;
}

export function removeLinkKeepText(
  text: string,
  start: number,
  end: number,
  label: string
): string {
  const safeStart = Math.max(0, Math.min(start, text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, text.length));
  return `${text.slice(0, safeStart)}${label}${text.slice(safeEnd)}`;
}

/** Converts inline Markdown links to clean plain text for copy/export/fallback. */
export function stripInlineLinkSyntax(input: string | undefined | null): string {
  return parseInlineLinks(input)
    .map((seg) => (seg.type === 'link' ? seg.label : seg.value))
    .join('');
}

export function isSourcesBlock(block: ArticleBlock): boolean {
  if (block.block_type !== 'callout') return false;
  const c = block.content || {};
  return c.role === 'sources' || (Array.isArray(c.sources) && c.sources.length > 0);
}

export function normalizeSourceItem(raw: Partial<ArticleSourceItem>, fallbackIndex = 0): ArticleSourceItem {
  return {
    id: raw.id?.trim() || `src-${Date.now()}-${fallbackIndex}`,
    source_name: (raw.source_name ?? '').trim(),
    title: (raw.title ?? '').trim(),
    url: (raw.url ?? '').trim(),
    open_in_new_tab: typeof raw.open_in_new_tab === 'boolean' ? raw.open_in_new_tab : true,
  };
}

export function formatSourcesFallbackText(sources: ArticleSourceItem[]): string {
  return sources
    .map((src, idx) => {
      const namePart = src.source_name?.trim();
      const titlePart = src.title?.trim();
      const label = namePart && titlePart ? `${namePart} — ${titlePart}` : titlePart || namePart || src.url.trim();
      const safeUrl = sanitizeArticleLinkUrl(src.url);
      return `${idx + 1}. ${label}${safeUrl ? ` (${safeUrl})` : ''}`;
    })
    .join('\n');
}

export function splitSourcesBlock(blocks: ArticleBlock[]): {
  contentBlocks: ArticleBlock[];
  sources: ArticleSourceItem[];
} {
  const contentBlocks: ArticleBlock[] = [];
  const sources: ArticleSourceItem[] = [];

  for (const block of blocks) {
    if (isSourcesBlock(block)) {
      const list = Array.isArray(block.content?.sources) ? block.content.sources : [];
      for (let i = 0; i < list.length; i += 1) {
        const item = list[i];
        if (item && (item.source_name?.trim() || item.title?.trim() || item.url?.trim())) {
          sources.push(normalizeSourceItem(item, i));
        }
      }
    } else {
      contentBlocks.push(block);
    }
  }

  return { contentBlocks, sources };
}

export function mergeSourcesBlock(
  contentBlocks: ArticleBlock[],
  sources: ArticleSourceItem[]
): ArticleBlock[] {
  const cleanedSources = sources
    .map((s, idx) => normalizeSourceItem(s, idx))
    .filter((s) => Boolean(s.source_name || s.title || s.url));

  const withoutExistingSources = contentBlocks.filter((b) => !isSourcesBlock(b));

  if (cleanedSources.length === 0) {
    return withoutExistingSources;
  }

  const sourcesBlock: ArticleBlock = {
    id: 'article-sources-block',
    block_order: withoutExistingSources.length,
    block_type: 'callout',
    content: {
      role: 'sources',
      title: 'المصادر والمراجع',
      text: formatSourcesFallbackText(cleanedSources),
      sources: cleanedSources,
    },
  };

  return [...withoutExistingSources, sourcesBlock];
}
