/**
 * Autonomous Server-Side Image Resolution & Branded Editorial Cover Preparation
 * for ALMASAHA NEWSROOM.
 *
 * Works identically in Node.js Express (server.ts) and Cloudflare Pages Functions
 * with ZERO native binary dependencies.
 *
 * Policy guarantees:
 *   - Uses the founder's saved Cover Studio template (`news_cover_templates`) when present,
 *     otherwise selects the appropriate approved preset (`breaking_bold` or `broadsheet_right`).
 *   - NEVER overwrites a manually saved custom PNG cover from NewsCoverStudio.
 *   - Validates existing RSS image URLs safely (SSRF-safe + HTTP 200 + image/*).
 *   - When missing/unreachable, searches the approved open & licensed Global Image Engine
 *     (Wikimedia Commons, Openverse, Met, ArtIC, Internet Archive — ZERO Pexels/Unsplash).
 *   - Builds a crisp 1200×675 typographic editorial SVG (`/api/news/:slug/cover.svg`) with full
 *     XML escaping for social cards & external previews (no blocked external <image href>).
 */

import {
  COVER_TEMPLATE_PRESETS,
  createDefaultCoverSettings,
  resolveCoverFontFamily,
  type NewsCoverDesignSettings,
  type SavedCoverTemplate,
} from '../../../src/lib/newsCoverConfig.ts';
import {
  formatIraqDisplay,
  getNewsCategoryLabel,
  type NewsCoverMeta,
  type NewsItem,
} from '../../../src/lib/newsTypes.ts';
import {
  applyFoundMediaToItem,
  findMissingMediaForNewsItem,
} from './missingMediaFinder.ts';
import { validateNewsImageUrl } from './mediaSearch.ts';
import { readNewsCoverTemplates, type NewsRuntimeEnv } from './vault.ts';

function isManualCustomCoverUrl(url?: string | null): boolean {
  if (!url || !url.trim()) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/png') || trimmed.startsWith('data:image/jpeg') || trimmed.startsWith('data:image/webp')) {
    return true;
  }
  if (/^\/api\/news\/[^/]+\/cover\.svg$/i.test(trimmed)) {
    return false;
  }
  return trimmed.startsWith('http://') || trimmed.startsWith('https://');
}

function resolveTemplateDesign(
  item: NewsItem,
  savedTemplates: SavedCoverTemplate[]
): {
  design: Omit<NewsCoverDesignSettings, 'headline' | 'subtitle' | 'imageUrl' | 'dateLabel'>;
  templateName?: string;
} {
  // Prefer the founder's latest saved Cover Studio template (unless item is breaking and there's a breaking preset saved)
  if (savedTemplates.length > 0) {
    const breakingMatch = item.isBreaking
      ? savedTemplates.find((t) => t.name.includes('عاجل') || t.settings.isBreaking)
      : undefined;
    const chosen = breakingMatch || savedTemplates[0];
    if (chosen?.settings) {
      return {
        design: chosen.settings,
        templateName: chosen.name,
      };
    }
  }

  const base = createDefaultCoverSettings();
  const presetId = item.isBreaking ? 'breaking_bold' : 'broadsheet_right';
  const preset = COVER_TEMPLATE_PRESETS.find((p) => p.id === presetId) ?? COVER_TEMPLATE_PRESETS[0];
  const merged: NewsCoverDesignSettings = {
    ...base,
    ...preset.defaults,
    isBreaking: Boolean(item.isBreaking),
  };

  return {
    design: {
      templateId: merged.templateId,
      categoryLabel: getNewsCategoryLabel(item.category),
      sourceLabel: item.sourceName || 'أخبار المساحة',
      isBreaking: merged.isBreaking,
      imageIsIllustrative: Boolean(item.imageIsIllustrative),
      headlineFont: merged.headlineFont,
      secondaryFont: merged.secondaryFont,
      customFontName: merged.customFontName,
      headlineSize: merged.headlineSize,
      headlineWeight: merged.headlineWeight,
      textColor: merged.textColor,
      accentColor: merged.accentColor,
      bgColorStart: merged.bgColorStart,
      bgColorEnd: merged.bgColorEnd,
      overlayOpacity: merged.overlayOpacity,
      textShadow: merged.textShadow,
      textAlign: merged.textAlign,
      textPosition: merged.textPosition,
      lineSpacing: merged.lineSpacing,
      showFrame: merged.showFrame,
      showBrandMark: merged.showBrandMark,
    },
    templateName: preset.label,
  };
}

export function buildCoverMetaForItem(
  item: NewsItem,
  savedTemplates: SavedCoverTemplate[],
  isTypographicFallback: boolean,
  nowIso: string
): NewsCoverMeta {
  const { design, templateName } = resolveTemplateDesign(item, savedTemplates);
  const locSuffix = item.governorateNameAr || item.countryNameAr;
  const catLabel = locSuffix
    ? `${getNewsCategoryLabel(item.category)} · ${locSuffix}`
    : getNewsCategoryLabel(item.category);

  return {
    templateId: design.templateId,
    templateName,
    headline: item.title.trim().slice(0, 160),
    subtitle: (item.summary || '').trim().slice(0, 220),
    categoryLabel: catLabel,
    sourceLabel: item.sourceName || 'أخبار المساحة',
    dateLabel: formatIraqDisplay(item.publishedAtIraq || item.publishedAt),
    isBreaking: Boolean(item.isBreaking),
    headlineFont: design.headlineFont || 'cairo',
    accentColor: design.accentColor || '#c59b57',
    bgColorStart: design.bgColorStart || '#121824',
    bgColorEnd: design.bgColorEnd || '#1f2b3f',
    textColor: design.textColor || '#f8f5ef',
    overlayOpacity:
      typeof design.overlayOpacity === 'number' && design.overlayOpacity >= 0 && design.overlayOpacity <= 0.95
        ? design.overlayOpacity
        : 0.78,
    showFrame: design.showFrame !== false,
    showBrandMark: design.showBrandMark !== false,
    isTypographicFallback,
    preparedAt: nowIso,
  };
}

export interface AutoCoverPrepareResult {
  ok: boolean;
  item: NewsItem;
  usedSearchFallback: boolean;
  isTypographicFallback: boolean;
  warning?: string;
  error?: string;
  retryable?: boolean;
}

export async function prepareNewsItemCover(
  item: NewsItem,
  env: NewsRuntimeEnv,
  opts?: {
    savedTemplates?: SavedCoverTemplate[];
    nowIso?: string;
    skipRemoteSearch?: boolean;
  }
): Promise<AutoCoverPrepareResult> {
  const nowIso = opts?.nowIso || new Date().toISOString();
  const savedTemplates = opts?.savedTemplates ?? (await readNewsCoverTemplates(env).catch(() => []));

  // Preserve editor's manually crafted custom PNG cover from NewsCoverStudio untouched
  if (isManualCustomCoverUrl(item.coverUrl)) {
    const meta = buildCoverMetaForItem(item, savedTemplates, false, nowIso);
    return {
      ok: true,
      usedSearchFallback: false,
      isTypographicFallback: false,
      item: {
        ...item,
        coverPrepared: true,
        coverPreparedAt: nowIso,
        coverError: null,
        coverMeta: item.coverMeta ?? meta,
      },
    };
  }

  let verifiedImageUrl: string | null = null;
  let imageSourceName = item.imageSourceName ?? null;
  let imageLicense = item.imageLicense ?? null;
  let imageIsIllustrative = Boolean(item.imageIsIllustrative);
  let usedSearchFallback = false;
  let warning: string | undefined;

  // 1. Validate RSS image if present
  if (item.imageUrl && item.imageUrl.trim()) {
    const check: { ok: boolean; url?: string; error?: string } = await validateNewsImageUrl(
      item.imageUrl.trim()
    ).catch((err) => ({
      ok: false,
      error: err instanceof Error ? err.message : 'تعذّر التحقق من صورة المصدر.',
    }));
    if (check.ok && check.url) {
      verifiedImageUrl = check.url;
    } else {
      warning = `صورة المصدر غير متاحة (${check.error || 'فشل التحقق'}) — سيتم البحث في المصادر المفتوحة.`;
    }
  }

  let verifiedImageOriginUrl = item.imageOriginUrl ?? null;
  let verifiedImageAttribution = item.imageAttribution ?? null;
  let workingItem = item;

  // 2. If missing/invalid, search ONLY strictly event-matching real media (ZERO generic/stock photos!)
  if (!verifiedImageUrl && !opts?.skipRemoteSearch) {
    try {
      const found = await findMissingMediaForNewsItem(item, env, {
        skipRemoteVideoSearch: Boolean(item.video?.url || (item.videos && item.videos.length > 0)),
      });

      if (found.imageUrl) {
        verifiedImageUrl = found.imageUrl;
        imageSourceName = found.imageSourceName || item.sourceName;
        imageLicense = found.imageLicense || 'ترخيص مفتوح';
        verifiedImageOriginUrl = found.imageOriginUrl;
        verifiedImageAttribution = found.imageAttribution;
        imageIsIllustrative = Boolean(found.imageIsIllustrative);
        usedSearchFallback = true;
        warning = undefined;
      }

      const applied = applyFoundMediaToItem(
        {
          ...item,
          imageUrl: verifiedImageUrl,
        },
        {
          ...found,
          imageUrl: null, // already applied above
        }
      );
      workingItem = applied.item;

      if (!verifiedImageUrl && !warning) {
        warning =
          found.error ||
          'لم يُعثر على صورة موثوقة مطابقة للحدث نفسه — أُبقي الخبر دون صورة غير مطابقة مع غلاف تحريري طباعي.';
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطأ غير متوقع أثناء البحث عن وسائط مطابقة.';
      return {
        ok: false,
        item: {
          ...item,
          coverPrepared: false,
          coverAttempts: (item.coverAttempts ?? 0) + 1,
          coverError: msg,
        },
        usedSearchFallback: true,
        isTypographicFallback: false,
        error: msg,
        retryable: true,
      };
    }
  }

  const isTypographicFallback = !verifiedImageUrl;
  const coverMeta = buildCoverMetaForItem(item, savedTemplates, isTypographicFallback, nowIso);

  const updated: NewsItem = {
    ...workingItem,
    imageUrl: verifiedImageUrl,
    imageAlt: item.imageAlt || item.title,
    imageSourceName,
    imageLicense,
    imageOriginUrl: verifiedImageOriginUrl,
    imageAttribution: verifiedImageAttribution,
    imageIsIllustrative,
    coverUrl: item.coverUrl && isManualCustomCoverUrl(item.coverUrl) ? item.coverUrl : null,
    coverPrepared: true,
    coverPreparedAt: nowIso,
    coverError: null,
    coverMeta,
  };

  return {
    ok: true,
    item: updated,
    usedSearchFallback,
    isTypographicFallback,
    warning,
  };
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    if ((cur + ' ' + words[i]).length <= maxChars) {
      cur = `${cur} ${words[i]}`;
    } else {
      lines.push(cur);
      if (lines.length >= maxLines - 1) {
        const rest = words.slice(i).join(' ');
        lines.push(rest.length > maxChars ? `${rest.slice(0, maxChars - 1).trim()}…` : rest);
        return lines;
      }
      cur = words[i];
    }
  }
  lines.push(cur);
  return lines.slice(0, maxLines);
}

/**
 * Generates a clean 1200×675 pure typographic SVG cover (zero external image hrefs)
 * suitable for `og:image`, RSS cards, and direct preview endpoints.
 */
export function buildNewsCoverSvg(item: NewsItem): string {
  const meta: NewsCoverMeta = item.coverMeta ?? {
    templateId: item.isBreaking ? 'breaking_bold' : 'broadsheet_right',
    headline: item.title,
    subtitle: item.summary,
    categoryLabel: `${getNewsCategoryLabel(item.category)}${item.governorateNameAr || item.countryNameAr ? ` · ${item.governorateNameAr || item.countryNameAr}` : ''}`,
    sourceLabel: item.sourceName || 'أخبار المساحة',
    dateLabel: formatIraqDisplay(item.publishedAtIraq || item.publishedAt),
    isBreaking: Boolean(item.isBreaking),
    headlineFont: 'cairo',
    accentColor: item.isBreaking ? '#ef4444' : '#c59b57',
    bgColorStart: item.isBreaking ? '#2b0d12' : '#121824',
    bgColorEnd: item.isBreaking ? '#12151c' : '#1f2b3f',
    textColor: '#f8f5ef',
    overlayOpacity: 0.82,
    showFrame: true,
    showBrandMark: true,
    isTypographicFallback: true,
    preparedAt: item.coverPreparedAt || item.updatedAt,
  };

  const safeColor = (c: string, fallback: string) =>
    /^#[0-9a-fA-F]{3,8}$/.test((c || '').trim()) ? c.trim() : fallback;

  const bg1 = safeColor(meta.bgColorStart, '#121824');
  const bg2 = safeColor(meta.bgColorEnd, '#1f2b3f');
  const accent = safeColor(meta.accentColor, '#c59b57');
  const fg = safeColor(meta.textColor, '#f8f5ef');
  const rawFont = resolveCoverFontFamily(meta.headlineFont || 'cairo');
  const fontFam = escapeXml(
    `${rawFont}, 'Noto Sans Arabic', 'Segoe UI', Tahoma, Arial, sans-serif`
  );

  const headlineLines = wrapLines(meta.headline || item.title, 32, 3);
  const subtitleLines = wrapLines(meta.subtitle || item.summary, 56, 2);

  const headlineSize = headlineLines.length >= 3 ? 46 : 52;
  const headlineLineStep = headlineLines.length >= 3 ? 64 : 72;
  const headlineStartY = headlineLines.length >= 3 ? 238 : 258;

  const headlineTspans = headlineLines
    .map(
      (line, idx) =>
        `<tspan x="1100" dy="${idx === 0 ? 0 : headlineLineStep}">${escapeXml(line)}</tspan>`
    )
    .join('');

  const subtitleY = Math.min(490, headlineStartY + headlineLines.length * headlineLineStep + 22);
  const subtitleTspans = subtitleLines
    .map(
      (line, idx) =>
        `<tspan x="1100" dy="${idx === 0 ? 0 : 38}">${escapeXml(line)}</tspan>`
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xml:lang="ar" width="1200" height="675" viewBox="0 0 1200 675" role="img" aria-label="${escapeXml(meta.headline)}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}" />
      <stop offset="100%" stop-color="${bg2}" />
    </linearGradient>
    <radialGradient id="glow" cx="15%" cy="20%" r="55%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.22" />
      <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#bg)" />
  <rect width="1200" height="675" fill="url(#glow)" />
  ${meta.showFrame ? `<rect x="38" y="38" width="1124" height="599" rx="18" fill="none" stroke="${accent}" stroke-opacity="0.45" stroke-width="2" />` : ''}
  <rect x="1096" y="100" width="6" height="52" rx="3" fill="${accent}" />
  <text x="1076" y="136" direction="rtl" unicode-bidi="plaintext" text-anchor="end" font-family="${fontFam}" font-size="24" font-weight="700" fill="${accent}">
    ${escapeXml(meta.isBreaking ? `عاجل · ${meta.categoryLabel}` : meta.categoryLabel)}
  </text>
  ${meta.showBrandMark ? `<text x="96" y="136" text-anchor="start" font-family="Arial, sans-serif" font-size="20" font-weight="700" letter-spacing="3" fill="${fg}" fill-opacity="0.82">ALMASAHA NEWS</text>` : ''}
  <text x="1100" y="${headlineStartY}" direction="rtl" unicode-bidi="plaintext" text-anchor="end" font-family="${fontFam}" font-size="${headlineSize}" font-weight="800" fill="${fg}">
    ${headlineTspans}
  </text>
  ${subtitleLines.length > 0 ? `<text x="1100" y="${subtitleY}" direction="rtl" unicode-bidi="plaintext" text-anchor="end" font-family="${fontFam}" font-size="24" font-weight="400" fill="${fg}" fill-opacity="0.8">${subtitleTspans}</text>` : ''}
  <line x1="96" y1="556" x2="1100" y2="556" stroke="${fg}" stroke-opacity="0.18" stroke-width="1.5" />
  <text x="1100" y="600" direction="rtl" unicode-bidi="plaintext" text-anchor="end" font-family="${fontFam}" font-size="22" font-weight="600" fill="${fg}" fill-opacity="0.88">
    المصدر: ${escapeXml(meta.sourceLabel)}
  </text>
  <text x="96" y="600" direction="rtl" unicode-bidi="plaintext" text-anchor="start" font-family="${fontFam}" font-size="20" fill="${fg}" fill-opacity="0.7">
    ${escapeXml(meta.dateLabel)}
  </text>
</svg>`;
}
