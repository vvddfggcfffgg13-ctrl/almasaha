/**
 * Compliant source adapters for ALMASAHA's independent Poets Encyclopedia (`الشعراء`).
 *
 * CRITICAL LEGAL & TECHNICAL HONESTY:
 * - `https://www.aldiwan.net/` is protected by a Cloudflare JS challenge (HTTP 403
 *   verified on `/`, `/sitemap.xml`, and `/cat-poets-iraq`). This adapter NEVER
 *   attempts to bypass anti-bot challenges, scrape behind blocks, or invent fake
 *   results. It probes honestly with a clear User-Agent and reports exact status.
 * - Optional permitted alternative: Arabic Wikipedia MediaWiki API (CC BY-SA 4.0,
 *   verified HTTP 200) for poet biographical drafts with full attribution metadata.
 * - Direct legal text/HTML paste importer for editors to structure & review content
 *   preserving Iraqi script letters (`گ چ ژ پ`).
 */

import {
  classifyPoemRights,
  normalizePoetName,
  parseImportedPoemText,
  POET_COUNTRIES,
  POET_ERAS,
  scorePoetNameMatch,
  type ExternalPoemCandidate,
  type ExternalPoetCandidate,
} from '../../../src/lib/poetsConfig.ts';

export type AldiwanAccessStatus =
  | 'accessible'
  | 'blocked_by_cloudflare'
  | 'rate_limited'
  | 'unreachable';

export interface AldiwanProbeResult {
  source: 'aldiwan';
  referenceUrl: string;
  accessStatus: AldiwanAccessStatus;
  httpStatus: number | null;
  checkedAt: string;
  messageAr: string;
}

const ALDIWAN_BASE = 'https://www.aldiwan.net';
const USER_AGENT = 'ALMASAHA-EditorialResearch/1.0 (+https://almasaha.pages.dev)';

export async function probeAldiwanAccess(targetPath = '/'): Promise<AldiwanProbeResult> {
  const checkedAt = new Date().toISOString();
  const safePath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
  const referenceUrl = `${ALDIWAN_BASE}${safePath}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8_000);

  try {
    const res = await fetch(referenceUrl, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      },
      signal: ctrl.signal,
    });

    if (res.status === 429) {
      return {
        source: 'aldiwan',
        referenceUrl,
        accessStatus: 'rate_limited',
        httpStatus: 429,
        checkedAt,
        messageAr:
          'موقع الديوان يطبّق تحديداً لمعدل الطلبات (HTTP 429). توقّفنا احتراماً لسياسة الموقع.',
      };
    }

    if (res.status === 403 || res.status === 503) {
      const body = (await res.text().catch(() => '')).slice(0, 2000).toLowerCase();
      const isCfChallenge =
        body.includes('just a moment') ||
        body.includes('cf-mitigated') ||
        body.includes('cloudflare') ||
        res.headers.get('cf-mitigated') === 'challenge';
      if (isCfChallenge || res.status === 403) {
        return {
          source: 'aldiwan',
          referenceUrl,
          accessStatus: 'blocked_by_cloudflare',
          httpStatus: res.status,
          checkedAt,
          messageAr:
            'موقع الديوان محمي حالياً بتحدي Cloudflare (HTTP 403) يمنع الجلب الآلي من الخادم. لا يتم تجاوز الحماية التزاماً بالضوابط القانونية والتقنية. استخدم البحث البديل المفتوح (ويكيبيديا العربية CC BY-SA 4.0) أو أداة الاستيراد باللصق اليدوي.',
        };
      }
    }

    if (!res.ok) {
      return {
        source: 'aldiwan',
        referenceUrl,
        accessStatus: 'unreachable',
        httpStatus: res.status,
        checkedAt,
        messageAr: `أعاد موقع الديوان حالة HTTP ${res.status} — تعذّر الجلب المباشر.`,
      };
    }

    return {
      source: 'aldiwan',
      referenceUrl,
      accessStatus: 'accessible',
      httpStatus: res.status,
      checkedAt,
      messageAr: 'موقع الديوان متاح حالياً للوصول المصرّح به (HTTP 200).',
    };
  } catch {
    return {
      source: 'aldiwan',
      referenceUrl,
      accessStatus: 'unreachable',
      httpStatus: null,
      checkedAt,
      messageAr: 'تعذّر الاتصال المباشر بموقع الديوان في هذه البيئة.',
    };
  } finally {
    clearTimeout(timer);
  }
}

function detectEraFromText(text: string): string {
  const hay = text || '';
  for (const era of POET_ERAS) {
    if (era === 'غير محدد') continue;
    if (hay.includes(era.replace('العصر ', ''))) return era;
  }
  if (/جاهل[يية]/.test(hay)) return 'العصر الجاهلي';
  if (/صدر الإسلام|مخضرم|صحابي/.test(hay)) return 'صدر الإسلام';
  if (/أموي|الأموية/.test(hay)) return 'العصر الأموي';
  if (/عباسي|العباسية/.test(hay)) return 'العصر العباسي';
  if (/أندلس/.test(hay)) return 'الأندلس';
  if (/مملوكي|عثماني|أيوبي/.test(hay)) return 'العصور اللاحقة';
  if (/معاصر|على قيد الحياة/.test(hay)) return 'العصر المعاصر';
  if (/القرن العشرين|حديث|النهضة/.test(hay)) return 'العصر الحديث';
  return 'غير محدد';
}

function detectCountryFromText(text: string): string {
  const hay = text || '';
  for (const country of POET_COUNTRIES) {
    if (country === 'غير محدد') continue;
    if (hay.includes(country)) return country;
  }
  if (/بغداد|البصرة|الكوفة|الموصل|النجف|كربلاء|عراقي/.test(hay)) return 'العراق';
  if (/دمشق|حلب|سوري/.test(hay)) return 'سوريا';
  if (/القاهرة|الإسكندرية|مصري/.test(hay)) return 'مصر';
  if (/بيروت|لبناني/.test(hay)) return 'لبنان';
  if (/القدس|فلسطيني/.test(hay)) return 'فلسطين';
  return 'غير محدد';
}

function extractDeathYearFromText(text: string): number | null {
  const match = (text || '').match(/(?:توفي|ت\.|الوفاة|وُفي|–|-)\s*(?:عام\s*|سنة\s*)?(1\d{3}|20\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isFinite(year) && year > 500 && year <= new Date().getFullYear() ? year : null;
}

/**
 * Compliant Arabic Wikipedia API search for poet biographies (CC BY-SA 4.0).
 * Strictly filters results with `scorePoetNameMatch` so unrelated names
 * from single-token overlap are never returned (e.g. searching
 * "بدر شاكر السياب" returns only matching entries for that poet).
 */
export async function searchWikipediaArabicPoets(query: string, limit = 6): Promise<{
  ok: boolean;
  candidates: ExternalPoetCandidate[];
  error?: string;
}> {
  const trimmed = (query || '').trim();
  if (!trimmed) return { ok: true, candidates: [] };

  // Query exact name first WITHOUT blindly appending "شاعر" (which previously caused unrelated hits)
  const url =
    `https://ar.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(trimmed)}` +
    `&gsrlimit=12&prop=extracts|info|langlinks&inprop=url&lllang=en&exintro=1&explaintext=1&format=json&origin=*`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      return { ok: false, candidates: [], error: `أعادت ويكيبيديا العربية حالة ${res.status}.` };
    }
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid?: number;
            title?: string;
            extract?: string;
            fullurl?: string;
            langlinks?: Array<{ lang?: string; '*'?: string }>;
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages || {});
    const scored = pages
      .filter((p) => p.title && p.extract)
      .map((p) => {
        const cleanTitle = String(p.title).replace(/\s*\(شاعر.*\)\s*$/, '').trim();
        const match = scorePoetNameMatch(trimmed, cleanTitle);
        return { p, cleanTitle, match };
      })
      .filter((item) => item.match.accepted)
      .sort((a, b) => b.match.score - a.match.score)
      .slice(0, Math.min(10, Math.max(1, limit)));

    const candidates: ExternalPoetCandidate[] = scored.map(({ p, cleanTitle, match }) => {
      const extract = String(p.extract || '').trim();
      const firstSentence = extract.split(/[.؟!]/)[0]?.trim() || extract.slice(0, 180);
      const era = detectEraFromText(extract);
      const country = detectCountryFromText(extract);
      const deathYear = extractDeathYearFromText(extract);
      const englishName = p.langlinks?.find((l) => l.lang === 'en')?.['*']?.replace(/\s*\(poet\)\s*$/i, '').trim() || '';
      const rights = classifyPoemRights({ era, deathYearGregorian: deathYear, explicitLicense: 'open_licensed' });
      return {
        source: 'wikipedia_ar',
        sourceLabel: 'ويكيبيديا العربية (CC BY-SA 4.0)',
        sourceRef: String(p.pageid || cleanTitle),
        sourceUrl: p.fullurl || `https://ar.wikipedia.org/wiki/${encodeURIComponent(String(p.title))}`,
        fullName: cleanTitle,
        englishName,
        matchScore: match.score,
        matchTier: match.tier === 'exact' ? 'exact' : 'variant',
        shortBio: firstSentence.slice(0, 260),
        literaryBiography: extract.slice(0, 4000),
        era,
        country,
        birthInfo: '',
        deathInfo: deathYear ? String(deathYear) : '',
        poeticSchool: '',
        notableWorks: [],
        extraInfo: {
          license: 'CC BY-SA 4.0',
          normalizedName: normalizePoetName(cleanTitle),
          ...(englishName ? { englishName } : {}),
        },
        rightsStatus: rights.status,
        rightsNote: 'سيرة مستوردة من ويكيبيديا العربية برخصة CC BY-SA 4.0 — يجب حفظ الإسناد الداخلي والمراجعة التحريرية.',
        license: 'CC BY-SA 4.0',
      };
    });
    return { ok: true, candidates };
  } catch (err) {
    return {
      ok: false,
      candidates: [],
      error:
        (err as { name?: string })?.name === 'AbortError'
          ? 'انتهت مهلة الاتصال بواجهة ويكيبيديا العربية.'
          : 'تعذّر الاتصال بويكيبيديا العربية في هذه البيئة.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parses an editor-pasted poem (e.g. from a public-domain diwan or direct submission)
 * preserving hemistichs and Iraqi Arabic script (`گ چ ژ پ`).
 */
export function buildPoemCandidateFromPaste(input: {
  title: string;
  poetName: string;
  rawText: string;
  era?: string;
  meter?: string;
  theme?: string;
  sourceUrl?: string;
  deathYearGregorian?: number | null;
  rightsStatus?: string | null;
  explicitLicense?: string | null;
}): ExternalPoemCandidate {
  const parsed = parseImportedPoemText(input.rawText);
  const rights = classifyPoemRights({
    era: input.era,
    deathYearGregorian: input.deathYearGregorian,
    rightsStatus: input.rightsStatus,
    explicitLicense: input.explicitLicense,
  });
  return {
    source: 'manual_paste',
    sourceRef: `paste:${normalizePoetName(input.poetName)}:${normalizePoetName(input.title)}`.slice(0, 140),
    sourceUrl: input.sourceUrl?.trim() || undefined,
    title: input.title.trim(),
    poetName: input.poetName.trim(),
    era: input.era?.trim() || undefined,
    meter: input.meter?.trim() || undefined,
    theme: input.theme?.trim() || undefined,
    versesRaw: (input.rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
    hemistichPairs: parsed.hemistichPairs,
    rightsStatus: rights.status,
    rightsNote: rights.note,
    allowFullImport: true,
  };
}
