/**
 * Unified Smart Real-Image Portrait Engine for ALMASAHA's Poets & Figures Encyclopedia.
 *
 * REUSES existing media infrastructure:
 *   - `runGlobalImageSearch` (Wikimedia Commons, AR/EN Wikipedia, museum open APIs)
 *   - `runRealMediaImport` (SSRF guard, magic-byte validation, SHA-256 dedup,
 *     Supabase Storage `article-images` upload & verification)
 *   - `updateMediaLibraryItem` (Founder Media & Rights Library metadata)
 *
 * STRICT EDITORIAL & RIGHTS RULES:
 *   - NEVER generates or uses AI images as portraits of real historical/public figures.
 *   - NEVER treats a search result URL as automatic reuse permission.
 *   - Filters out logos, flags, maps, coats of arms, signatures, stamps, SVGs, and icons.
 *   - Honestly reports `pending_verification` / `not_found` / `unavailable_rights` /
 *     `needs_review` instead of claiming fake success.
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import { runGlobalImageSearch, type GlobalMediaRuntimeEnv } from '../media/globalSearch.ts';
import { updateMediaLibraryItem } from '../media/library.ts';
import { runRealMediaImport, validateHttpsImportUrl } from '../media/pinterestImport.ts';
import type {
  PortraitCandidate,
  PortraitStatus,
} from '../../../src/lib/figuresConfig.ts';

const USER_AGENT = 'ALMASAHA-Encyclopedia/1.0 (+https://almasaha.pages.dev)';

const EXCLUDED_TITLE_RE =
  /\b(logo|flag|coat[_ ]of[_ ]arms|emblem|seal|map|diagram|chart|graph|signature|autograph|stamp|postage|coin|banknote|plaque|grave|tomb|cemetery|headstone|memorial|book[_ ]cover|cover|poster|icon|symbol|banner|watermark|locator|commons-logo|wikimedia|wikidata|svg)\b|شعار|علم|خريطة|توقيع|طابع|عملة|ضريح|قبر|نصب|غلاف/i;

function isRejectedPortraitUrlOrTitle(url: string, title: string): boolean {
  const u = (url || '').toLowerCase();
  const t = (title || '').toLowerCase();
  if (!u.startsWith('https://')) return true;
  if (u.endsWith('.svg') || u.includes('.svg/') || u.includes('.svg?')) return true;
  if (u.includes('upload.wikimedia.org/wikipedia/commons/thumb/') && u.endsWith('.svg.png')) return true;
  if (u.endsWith('.tif') || u.endsWith('.tiff') || u.endsWith('.pdf') || u.endsWith('.djvu')) return true;
  if (EXCLUDED_TITLE_RE.test(t) || EXCLUDED_TITLE_RE.test(u.split('/').pop() || '')) return true;
  return false;
}

function isLicenseAutoDownloadable(licenseCode: string, licenseText: string): boolean {
  const code = (licenseCode || '').toLowerCase();
  const text = (licenseText || '').toLowerCase();
  if (
    code === 'public_domain' ||
    code === 'cc0' ||
    code === 'cc_by' ||
    code === 'cc_by_sa' ||
    code === 'open_access'
  ) {
    return true;
  }
  if (
    text.includes('public domain') ||
    text.includes('cc0') ||
    text.includes('cc by') ||
    text.includes('cc-by') ||
    text.includes('no known copyright') ||
    text.includes('open access')
  ) {
    return !text.includes('nc') && !text.includes('nd') && !text.includes('fair use');
  }
  return false;
}

async function fetchWikipediaPageImage(
  lang: 'ar' | 'en',
  title: string
): Promise<PortraitCandidate | null> {
  const cleanTitle = (title || '').trim();
  if (!cleanTitle) return null;

  const endpoint = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=pageimages|info|imageinfo&inprop=url&piprop=thumbnail|original|name&pithumbsize=800&redirects=1&titles=${encodeURIComponent(cleanTitle)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7_000);

  try {
    const res = await fetch(endpoint, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid?: number;
            title?: string;
            missing?: string;
            fullurl?: string;
            pageimage?: string;
            thumbnail?: { source?: string; width?: number; height?: number };
            original?: { source?: string; width?: number; height?: number };
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages || {});
    const page = pages[0];
    if (!page || page.missing !== undefined || !page.pageimage) return null;

    const thumbUrl = page.thumbnail?.source || '';
    const originalUrl = page.original?.source || thumbUrl;
    const targetUrl =
      thumbUrl && thumbUrl.startsWith('https://') ? thumbUrl : originalUrl;
    if (!targetUrl || isRejectedPortraitUrlOrTitle(targetUrl, page.pageimage)) {
      return null;
    }

    // Fetch exact license metadata from Wikimedia Commons for this exact file
    let license = 'تحقّق من ترخيص ملف ويكيميديا كومنز';
    let licenseCode = 'unknown';
    let artist = '';
    let descriptionUrl = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(page.pageimage)}`;

    try {
      const metaUrl = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=extmetadata|url&titles=${encodeURIComponent(`File:${page.pageimage}`)}`;
      const metaRes = await fetch(metaUrl, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        signal: ctrl.signal,
      });
      if (metaRes.ok) {
        const metaData = (await metaRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                missing?: string;
                imageinfo?: Array<{
                  descriptionurl?: string;
                  extmetadata?: {
                    LicenseShortName?: { value?: string };
                    Artist?: { value?: string };
                    UsageTerms?: { value?: string };
                  };
                }>;
              }
            >;
          };
        };
        const metaPage = Object.values(metaData.query?.pages || {})[0];
        const info = metaPage?.imageinfo?.[0];
        if (info) {
          if (info.descriptionurl) descriptionUrl = info.descriptionurl;
          const licRaw =
            info.extmetadata?.LicenseShortName?.value ||
            info.extmetadata?.UsageTerms?.value ||
            '';
          if (licRaw) {
            license = licRaw.replace(/<[^>]+>/g, '').trim().slice(0, 100);
            const lc = license.toLowerCase();
            if (lc.includes('public domain') || lc.startsWith('pd')) licenseCode = 'public_domain';
            else if (lc.includes('cc0')) licenseCode = 'cc0';
            else if (lc.includes('cc by-sa')) licenseCode = 'cc_by_sa';
            else if (lc.includes('cc by') && !lc.includes('nc')) licenseCode = 'cc_by';
            else if (lc.includes('nc') || lc.includes('non-commercial')) licenseCode = 'cc_by_nc';
            else licenseCode = 'check_rights';
          }
          if (info.extmetadata?.Artist?.value) {
            artist = info.extmetadata.Artist.value.replace(/<[^>]+>/g, '').trim().slice(0, 120);
          }
        } else {
          // Local Wikipedia file (often Fair Use — DO NOT auto-download!)
          license = 'ملف محلي على ويكيبيديا (قد يكون استخداماً عادلاً — يتطلب مراجعة حقوق)';
          licenseCode = 'check_rights';
          descriptionUrl = page.fullurl || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title || cleanTitle)}`;
        }
      }
    } catch {
      // Keep conservative unknown status if metadata lookup failed
    }

    const allowAuto = isLicenseAutoDownloadable(licenseCode, license);
    const width = page.thumbnail?.width || page.original?.width;
    const height = page.thumbnail?.height || page.original?.height;

    return {
      id: `wiki_pi_${lang}_${page.pageid || encodeURIComponent(cleanTitle)}`,
      url: targetUrl,
      thumbUrl: thumbUrl || targetUrl,
      originalPageUrl: descriptionUrl,
      title: `${page.title || cleanTitle} — ${page.pageimage}`,
      provider: lang === 'ar' ? 'wikipedia_ar' : 'wikipedia_en',
      sourceName: lang === 'ar' ? 'ويكيبيديا العربية / كومنز' : 'ويكيبيديا الإنجليزية / كومنز',
      photographer: artist || undefined,
      license,
      licenseCode,
      attributionText: artist
        ? `${artist} — ${license}`
        : `ويكيميديا كومنز — ${license}`,
      rightsCategory: allowAuto ? 'reusable_open' : 'rights_unclear',
      width,
      height,
      identityStatus: 'verified',
      identityConfidence: 92,
      matchReason: `صورة الصفحة الرسمية في ويكيبيديا ${lang === 'ar' ? 'العربية' : 'الإنجليزية'} للمطابقة المباشرة «${page.title || cleanTitle}».`,
      allowAutoDownload: allowAuto,
      suggestedPortraitStatus: allowAuto ? 'pending_verification' : 'unavailable_rights',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface SearchRealPortraitsInput {
  name: string;
  englishName?: string;
  role?: string;
  country?: string;
  wikiArTitle?: string;
  wikiEnTitle?: string;
  excludeUrls?: string[];
  limit?: number;
  fastOnly?: boolean;
  env?: GlobalMediaRuntimeEnv;
}

export interface SearchRealPortraitsResult {
  ok: boolean;
  candidates: PortraitCandidate[];
  bestCandidate: PortraitCandidate | null;
  portraitStatus: PortraitStatus;
  warnings: string[];
}

/**
 * Searches real, licensed/open historical or public portraits for a poet or figure.
 * NEVER uses AI generation and NEVER returns logos/flags/diagrams.
 */
export async function searchRealPortraits(
  input: SearchRealPortraitsInput
): Promise<SearchRealPortraitsResult> {
  const name = (input.name || '').trim();
  const englishName = (input.englishName || '').trim();
  if (!name && !englishName) {
    return { ok: false, candidates: [], bestCandidate: null, portraitStatus: 'not_found', warnings: ['الاسم مطلوب للبحث عن الصورة.'] };
  }

  const excludeSet = new Set((input.excludeUrls || []).map((u) => u.trim()).filter(Boolean));
  const limit = Math.max(1, Math.min(12, input.limit || 8));
  const warnings: string[] = [];
  const candidates: PortraitCandidate[] = [];

  // 1. Direct AR & EN Wikipedia PageImages lookup (highest accuracy for exact people)
  const [arPi, enPi] = await Promise.all([
    input.wikiArTitle || name
      ? fetchWikipediaPageImage('ar', input.wikiArTitle || name)
      : Promise.resolve(null),
    input.wikiEnTitle || englishName
      ? fetchWikipediaPageImage('en', input.wikiEnTitle || englishName)
      : Promise.resolve(null),
  ]);

  if (arPi && !excludeSet.has(arPi.url)) candidates.push(arPi);
  if (enPi && !excludeSet.has(enPi.url)) candidates.push(enPi);

  // 2. Multi-source open-access museum & Wikimedia Commons search via existing globalSearch engine
  if (!input.fastOnly || candidates.length === 0) {
    try {
      const searchRes = await runGlobalImageSearch(
        {
          query: englishName || name,
          overrideEntityName: name || englishName,
          keywords: [input.role || '', input.country || '', 'portrait'].filter(Boolean),
          contentType: 'history',
          orientation: 'all',
          style: 'all',
          limit: 16,
          excludeUrls: Array.from(excludeSet),
          providers: ['wikimedia', 'wikipedia_ar', 'wikipedia_en', 'cleveland', 'vam', 'wellcome', 'artic'],
        },
        input.env || {}
      );
      warnings.push(...searchRes.warnings.slice(0, 3));

      for (const item of searchRes.results) {
        if (excludeSet.has(item.url) || isRejectedPortraitUrlOrTitle(item.url, item.title)) continue;
        // Skip tiny thumbnails (< 200px)
        if ((item.width && item.width < 200) || (item.height && item.height < 200)) continue;

        const allowAuto = isLicenseAutoDownloadable(item.licenseCode, item.license);
        const identityStatus = item.identityStatus || 'uncertain';
        const identityConfidence = Number(item.identityConfidence ?? item.matchScore ?? 50);

        candidates.push({
          id: item.id,
          url: item.url,
          thumbUrl: item.thumbUrl || item.url,
          originalPageUrl: item.originalPageUrl,
          title: item.title,
          provider: item.provider,
          sourceName: item.sourceName,
          photographer: item.photographer,
          license: item.license,
          licenseCode: item.licenseCode,
          attributionText: item.attributionText,
          rightsCategory: allowAuto ? 'reusable_open' : 'rights_unclear',
          width: item.width,
          height: item.height,
          identityStatus,
          identityConfidence,
          matchReason: item.entityMatchReason || item.relevanceReason,
          allowAutoDownload: allowAuto && (identityStatus === 'verified' || identityStatus === 'likely'),
          suggestedPortraitStatus:
            !allowAuto
              ? 'unavailable_rights'
              : identityStatus === 'verified'
              ? 'pending_verification'
              : 'needs_review',
        });
      }
    } catch {
      warnings.push('تعثّر البحث الموسّع في بعض الأرشيفات المفتوحة مؤقتاً.');
    }
  }

  // Deduplicate by normalized URL (strip query strings / resize segments)
  const seen = new Set<string>();
  const deduped: PortraitCandidate[] = [];
  for (const c of candidates) {
    const key = c.url.split('?')[0].toLowerCase().replace(/\/\d+px-/, '/');
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(c);
  }

  // Rank: verified+reusable first, then likely+reusable, then portrait-ish aspect, then confidence
  deduped.sort((a, b) => {
    const score = (c: PortraitCandidate) => {
      let s = 0;
      if (c.allowAutoDownload) s += 50;
      if (c.identityStatus === 'verified') s += 40;
      else if (c.identityStatus === 'likely') s += 20;
      if (c.provider === 'wikipedia_ar' || c.provider === 'wikipedia_en') s += 15;
      if (c.width && c.height && c.height >= c.width * 0.85) s += 6; // portrait/square bonus
      s += Math.min(20, c.identityConfidence / 5);
      return s;
    };
    return score(b) - score(a);
  });

  const finalList = deduped.slice(0, limit);
  const bestCandidate = finalList[0] || null;
  let portraitStatus: PortraitStatus = 'not_found';
  if (bestCandidate) {
    portraitStatus = bestCandidate.allowAutoDownload
      ? bestCandidate.identityStatus === 'verified' || bestCandidate.identityStatus === 'likely'
        ? 'pending_verification'
        : 'needs_review'
      : 'unavailable_rights';
  }

  return {
    ok: true,
    candidates: finalList,
    bestCandidate,
    portraitStatus,
    warnings,
  };
}

export interface PersistPortraitResult {
  ok: boolean;
  portraitUrl: string | null;
  portraitStatus: PortraitStatus;
  portraitSourceName: string | null;
  portraitSourceUrl: string | null;
  portraitLicense: string | null;
  portraitLibraryId: string | null;
  duplicate?: boolean;
  messageAr: string;
}

/**
 * Downloads a verified open-licensed portrait candidate into Supabase Storage
 * (`article-images`) via the existing `runRealMediaImport` pipeline, records
 * full source/license metadata in the Founder Media Library, and links it to
 * the poet or figure profile.
 */
export async function fetchAndPersistPortrait(params: {
  candidate: PortraitCandidate;
  subjectType: 'poet' | 'figure';
  subjectId?: string;
  subjectName: string;
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv;
  vaultAuth?: VaultAuthContext;
}): Promise<PersistPortraitResult> {
  const { candidate, subjectType, subjectId, subjectName, env, vaultAuth } = params;

  if (!candidate.allowAutoDownload && candidate.rightsCategory === 'rights_unclear') {
    return {
      ok: false,
      portraitUrl: null,
      portraitStatus: 'unavailable_rights',
      portraitSourceName: candidate.sourceName,
      portraitSourceUrl: candidate.originalPageUrl || candidate.url,
      portraitLicense: candidate.license,
      portraitLibraryId: null,
      messageAr: 'الصورة غير متاحة بحقوق نشر مناسبة للاستيراد التلقائي. يرجى المراجعة أو رفع صورة مرخّصة يدوياً.',
    };
  }

  const importRes = await runRealMediaImport(
    {
      mode: 'direct_url',
      url: candidate.url,
      title: `بورتريه: ${subjectName}`.slice(0, 140),
      description: `${candidate.matchReason || ''} (${candidate.sourceName})`.trim().slice(0, 380),
      attributionText: candidate.attributionText,
      license: candidate.license,
      rightsCategory: candidate.rightsCategory === 'reusable_open' ? 'reusable_open' : 'external_licensed',
    },
    env,
    vaultAuth
  );

  if (!importRes.ok) {
    // Honest reporting: never claim an external URL was locally imported!
    if (importRes.errorCode === 'storage_unavailable') {
      return {
        ok: false,
        portraitUrl: candidate.url,
        portraitStatus: 'pending_verification',
        portraitSourceName: candidate.sourceName,
        portraitSourceUrl: candidate.originalPageUrl || candidate.url,
        portraitLicense: candidate.license,
        portraitLibraryId: null,
        messageAr:
          'تم العثور على صورة موثّقة، لكن حاوية Supabase Storage غير مهيّأة في هذه البيئة لحفظ نسخة محلية. تبقى الصورة في حالة «بانتظار التحقق».',
      };
    }
    return {
      ok: false,
      portraitUrl: null,
      portraitStatus: 'needs_review',
      portraitSourceName: candidate.sourceName,
      portraitSourceUrl: candidate.originalPageUrl || candidate.url,
      portraitLicense: candidate.license,
      portraitLibraryId: null,
      messageAr: importRes.error || 'تعذّر تحميل وحفظ الصورة داخل مكتبة الوسائط.',
    };
  }

  // Link the imported media library record to the poet/figure profile
  if (subjectId && importRes.item?.id) {
    await updateMediaLibraryItem(
      env,
      importRes.item.id,
      {
        linkedContentId: subjectId,
        linkedContentType: subjectType,
        linkedContentTitle: subjectName,
      },
      vaultAuth
    ).catch(() => null);
  }

  return {
    ok: true,
    portraitUrl: importRes.publicUrl,
    portraitStatus: 'fetched',
    portraitSourceName: candidate.sourceName,
    portraitSourceUrl: candidate.originalPageUrl || candidate.url,
    portraitLicense: candidate.license,
    portraitLibraryId: importRes.item?.id || null,
    duplicate: importRes.duplicate,
    messageAr: importRes.duplicate
      ? 'تمت إعادة استخدام الصورة من مكتبة الوسائط (مطابقة SHA-256 دون تكرار).'
      : 'تم جلب الصورة الحقيقية والتحقق منها وحفظها في مكتبة الوسائط بنجاح.',
  };
}

/**
 * Convenience helper: searches for a real portrait and auto-persists the best
 * verified open-licensed candidate (never AI-generated).
 */
export async function autoAttachPortraitForEntity(params: {
  name: string;
  englishName?: string;
  role?: string;
  country?: string;
  wikiArTitle?: string;
  wikiEnTitle?: string;
  subjectType: 'poet' | 'figure';
  subjectId?: string;
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv;
  vaultAuth?: VaultAuthContext;
}): Promise<PersistPortraitResult> {
  const search = await searchRealPortraits({
    name: params.name,
    englishName: params.englishName,
    role: params.role,
    country: params.country,
    wikiArTitle: params.wikiArTitle,
    wikiEnTitle: params.wikiEnTitle,
    limit: 5,
    fastOnly: true,
    env: params.env,
  });

  if (!search.bestCandidate) {
    return {
      ok: false,
      portraitUrl: null,
      portraitStatus: 'not_found',
      portraitSourceName: null,
      portraitSourceUrl: null,
      portraitLicense: null,
      portraitLibraryId: null,
      messageAr: 'لم يُعثر على صورة حقيقية موثّقة في المصادر المفتوحة.',
    };
  }

  const eligible = search.candidates.find((c) => c.allowAutoDownload);
  if (!eligible) {
    return {
      ok: false,
      portraitUrl: null,
      portraitStatus: 'unavailable_rights',
      portraitSourceName: search.bestCandidate.sourceName,
      portraitSourceUrl: search.bestCandidate.originalPageUrl || search.bestCandidate.url,
      portraitLicense: search.bestCandidate.license,
      portraitLibraryId: null,
      messageAr: 'تم العثور على صورة محتملة، لكن حقوق إعادة النشر غير واضحة أو غير متاحة للاستيراد التلقائي.',
    };
  }

  return fetchAndPersistPortrait({
    candidate: eligible,
    subjectType: params.subjectType,
    subjectId: params.subjectId,
    subjectName: params.name,
    env: params.env,
    vaultAuth: params.vaultAuth,
  });
}

/**
 * Checks whether an existing profile's portrait URL is alive and reachable.
 * Guarded by `validateHttpsImportUrl` (SSRF safe).
 */
export async function checkPortraitHealth(rawUrl: string): Promise<{ healthy: boolean; status?: number; reason?: string }> {
  const check = validateHttpsImportUrl(rawUrl);
  if (!check.ok) return { healthy: false, reason: check.error };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7_000);
  try {
    let res = await fetch(check.url.toString(), { method: 'HEAD', redirect: 'manual', signal: ctrl.signal });
    if (res.status === 405 || res.status === 403) {
      res = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: { Range: 'bytes=0-31' },
        signal: ctrl.signal,
      });
    }
    const ok = res.ok || res.status === 206 || (res.status >= 300 && res.status < 400);
    return { healthy: ok, status: res.status, reason: ok ? undefined : `HTTP ${res.status}` };
  } catch {
    return { healthy: false, reason: 'تعذّر الوصول إلى رابط الصورة.' };
  } finally {
    clearTimeout(timer);
  }
}
