import type { ArticleBlock } from '../types/database';
import { sanitizeUrl } from './utils';

export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'link'; text: string; href: string; external: boolean };

/**
 * Pure, XSS-safe inline markup parser.
 * Supports:
 *   - [label](url)   (only https://, http://, or internal / paths via sanitizeUrl)
 *   - **bold**
 *   - *italic*
 * Never produces HTML strings; callers render React JSX directly.
 */
export function parseInlineTokens(input: string): InlineToken[] {
  if (!input) return [];
  const tokens: InlineToken[] = [];
  // Order matters: links first, then **bold**, then *italic*
  const pattern = /\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', text: input.slice(lastIndex, match.index) });
    }

    if (match[1] !== undefined && match[2] !== undefined) {
      const label = match[1];
      const rawUrl = match[2];
      const safe = sanitizeUrl(rawUrl);
      if (safe) {
        const external = safe.startsWith('http://') || safe.startsWith('https://');
        tokens.push({ type: 'link', text: label, href: safe, external });
      } else {
        // Unsafe protocol (e.g. javascript:, data:) — render safely as plain text
        tokens.push({ type: 'text', text: label });
      }
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'bold', text: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'italic', text: match[4] });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', text: input.slice(lastIndex) });
  }

  return tokens;
}

export interface WrapResult {
  nextValue: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * Wrap selected textarea range with symmetric markup (** or *).
 */
export function wrapSelectionWithMarkup(
  value: string,
  start: number,
  end: number,
  marker: '**' | '*',
  placeholder = 'نص'
): WrapResult {
  const safeStart = Math.max(0, Math.min(start, value.length));
  const safeEnd = Math.max(safeStart, Math.min(end, value.length));
  const selected = value.slice(safeStart, safeEnd) || placeholder;
  const replacement = `${marker}${selected}${marker}`;
  const nextValue = value.slice(0, safeStart) + replacement + value.slice(safeEnd);
  return {
    nextValue,
    selectionStart: safeStart + marker.length,
    selectionEnd: safeStart + marker.length + selected.length,
  };
}

/**
 * Insert a validated markdown link [label](url) replacing the selection range.
 */
export function insertLinkMarkup(
  value: string,
  start: number,
  end: number,
  label: string,
  rawUrl: string
): WrapResult | null {
  const safe = sanitizeUrl(rawUrl);
  if (!safe) return null;
  const cleanLabel = label.trim() || safe;
  const safeStart = Math.max(0, Math.min(start, value.length));
  const safeEnd = Math.max(safeStart, Math.min(end, value.length));
  const replacement = `[${cleanLabel}](${safe})`;
  const nextValue = value.slice(0, safeStart) + replacement + value.slice(safeEnd);
  return {
    nextValue,
    selectionStart: safeStart + replacement.length,
    selectionEnd: safeStart + replacement.length,
  };
}

export interface SourceReferenceItem {
  id: string;
  label: string;
  url: string;
}

export const DEFAULT_SOURCES_HEADING = 'المصادر والمراجع';

/**
 * Detect whether an ArticleBlock is a titled sources/references list block.
 * Uses only the existing `list` block_type and `content.title` / `content.items` fields
 * so zero database schema changes are required.
 */
export function isSourcesBlock(block: ArticleBlock): boolean {
  return block.block_type === 'list' && Boolean(block.content?.title?.trim());
}

export function formatSourceItem(item: Pick<SourceReferenceItem, 'label' | 'url'>): string {
  const cleanLabel = item.label.trim();
  const safeUrl = sanitizeUrl(item.url);
  if (cleanLabel && safeUrl) {
    return `[${cleanLabel}](${safeUrl})`;
  }
  if (safeUrl) {
    return `[${safeUrl}](${safeUrl})`;
  }
  return cleanLabel;
}

export function parseSourceItem(raw: string, index: number): SourceReferenceItem {
  const trimmed = raw.trim();
  const mdMatch = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(trimmed);
  if (mdMatch) {
    return {
      id: `src-${index}-${Math.random().toString(36).slice(2, 6)}`,
      label: mdMatch[1].trim(),
      url: sanitizeUrl(mdMatch[2]) || '',
    };
  }
  return {
    id: `src-${index}-${Math.random().toString(36).slice(2, 6)}`,
    label: trimmed,
    url: '',
  };
}

/**
 * Build a clean `list` ArticleBlock for optional sources/references,
 * or return null when all items are empty.
 */
export function buildSourcesBlock(
  heading: string,
  items: SourceReferenceItem[]
): ArticleBlock | null {
  const formatted = items.map(formatSourceItem).filter((s) => s.length > 0);
  if (formatted.length === 0) return null;
  return {
    id: 'sources-section',
    block_order: 9999,
    block_type: 'list',
    content: {
      title: heading.trim() || DEFAULT_SOURCES_HEADING,
      ordered: true,
      items: formatted,
    },
  };
}

/**
 * Split loaded article blocks into body blocks and an optional trailing sources section.
 */
export function extractSourcesFromBlocks(blocks: ArticleBlock[]): {
  bodyBlocks: ArticleBlock[];
  sourcesHeading: string;
  sources: SourceReferenceItem[];
} {
  if (blocks.length === 0) {
    return { bodyBlocks: [], sourcesHeading: DEFAULT_SOURCES_HEADING, sources: [] };
  }
  const last = blocks[blocks.length - 1];
  if (isSourcesBlock(last)) {
    const items = (last.content.items ?? []).map((raw, idx) => parseSourceItem(raw, idx));
    return {
      bodyBlocks: blocks.slice(0, -1),
      sourcesHeading: last.content.title?.trim() || DEFAULT_SOURCES_HEADING,
      sources: items,
    };
  }
  return { bodyBlocks: blocks, sourcesHeading: DEFAULT_SOURCES_HEADING, sources: [] };
}

/**
 * Normalize an article slug to URL-safe lowercase ASCII characters & hyphens.
 * Returns empty string if input contains no valid ASCII characters.
 */
export function normalizeAsciiSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
