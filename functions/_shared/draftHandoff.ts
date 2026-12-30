/**
 * Server-Side Regular Drafts Persistence Helper.
 *
 * Writes completed Editorial Studio & Newsroom items into the EXISTING
 * Supabase tables (`public.articles` + `public.article_blocks`) with:
 *   - ZERO schema changes (strictly existing columns only)
 *   - Idempotent deduplication by deterministic slug + marker tag in `seo_description`
 *   - Honest error reporting (NEVER fakes success when Supabase credentials are missing)
 *   - Safe auth: prefers server `SUPABASE_SERVICE_ROLE_KEY`, otherwise uses verified founder Bearer token
 */

import type { RegularDraftBundle } from '../../src/lib/draftHandoff.ts';
import type { VaultAuthContext } from './ai/vault.ts';
import { redactSecretsForLog } from '../../src/lib/safeJson.ts';

export interface HandoffEnv {
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

export interface HandoffPersistResult {
  ok: boolean;
  articleId?: string;
  slug?: string;
  action?: 'created' | 'updated';
  retryable: boolean;
  error?: string;
}

function resolveSupabaseCredentials(
  env: HandoffEnv,
  vaultAuth?: VaultAuthContext
): { url: string; apiKey: string; bearer: string } | null {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = String(env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const userToken = String(vaultAuth?.accessToken || '').trim();

  if (!url) return null;
  if (serviceKey) {
    return { url, apiKey: serviceKey, bearer: serviceKey };
  }
  if (anonKey && userToken) {
    return { url, apiKey: anonKey, bearer: userToken };
  }
  return null;
}

function buildHeaders(apiKey: string, bearer: string, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: apiKey,
    Authorization: `Bearer ${bearer}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function resolveCategoryId(
  creds: { url: string; apiKey: string; bearer: string },
  preferredSlug: string
): Promise<string | null> {
  try {
    const encodedSlug = encodeURIComponent(preferredSlug);
    const res = await fetch(
      `${creds.url}/rest/v1/categories?slug=eq.${encodedSlug}&select=id&limit=1`,
      { headers: buildHeaders(creds.apiKey, creds.bearer) }
    );
    if (res.ok) {
      const rows = (await res.json()) as Array<{ id?: string }>;
      if (rows[0]?.id) return rows[0].id;
    }

    const fallbackRes = await fetch(
      `${creds.url}/rest/v1/categories?select=id&order=display_order.asc&limit=1`,
      { headers: buildHeaders(creds.apiKey, creds.bearer) }
    );
    if (fallbackRes.ok) {
      const rows = (await fallbackRes.json()) as Array<{ id?: string }>;
      if (rows[0]?.id) return rows[0].id;
    }
  } catch {
    // Allow null category_id when lookup fails transiently
  }
  return null;
}

async function findExistingDraftArticle(
  creds: { url: string; apiKey: string; bearer: string },
  slug: string,
  markerTag: string
): Promise<{ id: string; slug: string; status?: string } | null> {
  try {
    const encodedSlug = encodeURIComponent(slug);
    const bySlugRes = await fetch(
      `${creds.url}/rest/v1/articles?slug=eq.${encodedSlug}&select=id,slug,status&limit=1`,
      { headers: buildHeaders(creds.apiKey, creds.bearer) }
    );
    if (bySlugRes.ok) {
      const rows = (await bySlugRes.json()) as Array<{ id?: string; slug?: string; status?: string }>;
      if (rows[0]?.id && rows[0]?.slug) {
        return { id: rows[0].id, slug: rows[0].slug, status: rows[0].status };
      }
    }

    const safePattern = encodeURIComponent(`*${markerTag}*`);
    const byMarkerRes = await fetch(
      `${creds.url}/rest/v1/articles?seo_description=ilike.${safePattern}&select=id,slug,status&limit=1`,
      { headers: buildHeaders(creds.apiKey, creds.bearer) }
    );
    if (byMarkerRes.ok) {
      const rows = (await byMarkerRes.json()) as Array<{ id?: string; slug?: string; status?: string }>;
      if (rows[0]?.id && rows[0]?.slug) {
        return { id: rows[0].id, slug: rows[0].slug, status: rows[0].status };
      }
    }
  } catch {
    // Proceed to insert; unique slug constraint prevents duplicate rows if DB race occurs
  }
  return null;
}

/**
 * Persists a mapped `RegularDraftBundle` idempotently into `public.articles`
 * and `public.article_blocks`. Never overwrites an already-published article's
 * status back to draft!
 */
export async function persistRegularDraftToSupabase(
  env: HandoffEnv,
  bundle: RegularDraftBundle,
  vaultAuth?: VaultAuthContext
): Promise<HandoffPersistResult> {
  const creds = resolveSupabaseCredentials(env, vaultAuth);
  if (!creds) {
    return {
      ok: false,
      retryable: true,
      error:
        'تعذّر النقل التلقائي إلى المسودات الاعتيادية حالياً لأن إعدادات اتصال Supabase غير مكتملة على الخادم. احتُفظ بالمقال كاملاً داخل الدفعة لإعادة المحاولة تلقائياً.',
    };
  }

  try {
    const [categoryId, existing] = await Promise.all([
      bundle.article.category_id
        ? Promise.resolve(bundle.article.category_id)
        : resolveCategoryId(creds, bundle.categorySlug),
      findExistingDraftArticle(creds, bundle.article.slug, bundle.markerTag),
    ]);

    const now = new Date().toISOString();
    const articlePayload = {
      ...bundle.article,
      category_id: categoryId,
      created_by: bundle.article.created_by || vaultAuth?.userId || null,
      updated_at: now,
    };

    let articleId = '';
    let resolvedSlug = bundle.article.slug;
    let action: 'created' | 'updated' = 'created';

    if (existing) {
      articleId = existing.id;
      resolvedSlug = existing.slug;
      action = 'updated';

      // Never downgrade an already-published article back to draft during retry/sync
      if (existing.status === 'published') {
        return {
          ok: true,
          articleId,
          slug: resolvedSlug,
          action: 'updated',
          retryable: false,
        };
      }

      const patchPayload = {
        ...articlePayload,
        slug: resolvedSlug,
        status: existing.status === 'in_review' ? 'in_review' : 'draft',
      };

      const patchRes = await fetch(
        `${creds.url}/rest/v1/articles?id=eq.${encodeURIComponent(articleId)}`,
        {
          method: 'PATCH',
          headers: buildHeaders(creds.apiKey, creds.bearer, { Prefer: 'return=representation' }),
          body: JSON.stringify(patchPayload),
        }
      );

      if (!patchRes.ok) {
        const errText = await patchRes.text().catch(() => '');
        return {
          ok: false,
          retryable: patchRes.status >= 500 || patchRes.status === 429 || patchRes.status === 0,
          error: `تعذّر تحديث المسودة الاعتيادية (${patchRes.status}): ${redactSecretsForLog(errText.slice(0, 200))}`,
        };
      }
    } else {
      const insertRes = await fetch(`${creds.url}/rest/v1/articles`, {
        method: 'POST',
        headers: buildHeaders(creds.apiKey, creds.bearer, { Prefer: 'return=representation' }),
        body: JSON.stringify({
          ...articlePayload,
          created_at: now,
        }),
      });

      if (!insertRes.ok) {
        const errText = await insertRes.text().catch(() => '');
        return {
          ok: false,
          retryable: insertRes.status >= 500 || insertRes.status === 429 || insertRes.status === 409,
          error: `تعذّر إنشاء المسودة الاعتيادية (${insertRes.status}): ${redactSecretsForLog(errText.slice(0, 200))}`,
        };
      }

      const createdRows = (await insertRes.json()) as Array<{ id?: string; slug?: string }>;
      if (!createdRows[0]?.id) {
        return {
          ok: false,
          retryable: true,
          error: 'لم يُعد خادم قاعدة البيانات معرّف المسودة بعد الحفظ.',
        };
      }
      articleId = createdRows[0].id;
      resolvedSlug = createdRows[0].slug || bundle.article.slug;
      action = 'created';
    }

    // Replace blocks cleanly preserving exact block_order
    const delRes = await fetch(
      `${creds.url}/rest/v1/article_blocks?article_id=eq.${encodeURIComponent(articleId)}`,
      {
        method: 'DELETE',
        headers: buildHeaders(creds.apiKey, creds.bearer),
      }
    );
    if (!delRes.ok && delRes.status !== 404) {
      const errText = await delRes.text().catch(() => '');
      return {
        ok: false,
        articleId,
        slug: resolvedSlug,
        retryable: true,
        error: `حُفظ رأس المسودة لكن تعذّر تحديث فقرات المقال (${delRes.status}): ${redactSecretsForLog(errText.slice(0, 180))}`,
      };
    }

    if (bundle.blocks.length > 0) {
      const blockRows = bundle.blocks.map((b, idx) => ({
        article_id: articleId,
        block_order: idx,
        block_type: b.block_type,
        content: b.content,
      }));
      const blkRes = await fetch(`${creds.url}/rest/v1/article_blocks`, {
        method: 'POST',
        headers: buildHeaders(creds.apiKey, creds.bearer, { Prefer: 'return=minimal' }),
        body: JSON.stringify(blockRows),
      });
      if (!blkRes.ok) {
        const errText = await blkRes.text().catch(() => '');
        return {
          ok: false,
          articleId,
          slug: resolvedSlug,
          retryable: true,
          error: `حُفظ رأس المسودة لكن تعذّر نقل الفقرات الكاملة (${blkRes.status}): ${redactSecretsForLog(errText.slice(0, 180))}`,
        };
      }
    }

    // Best-effort audit log entry (non-blocking)
    try {
      await fetch(`${creds.url}/rest/v1/audit_logs`, {
        method: 'POST',
        headers: buildHeaders(creds.apiKey, creds.bearer, { Prefer: 'return=minimal' }),
        body: JSON.stringify({
          actor_id: vaultAuth?.userId || null,
          action: action === 'created' ? 'draft_handoff_created' : 'draft_handoff_updated',
          entity_type: 'article',
          entity_id: articleId,
          details: {
            source_system: bundle.sourceSystem,
            source_item_id: bundle.sourceItemId,
            blocks_count: bundle.blocks.length,
            sources_count: bundle.sources.length,
            keywords: bundle.keywords,
          },
        }),
      });
    } catch {
      // Audit logging must never block draft handoff
    }

    return {
      ok: true,
      articleId,
      slug: resolvedSlug,
      action,
      retryable: false,
    };
  } catch (err) {
    return {
      ok: false,
      retryable: true,
      error: `خطأ شبكي أثناء النقل إلى المسودات الاعتيادية: ${redactSecretsForLog(
        err instanceof Error ? err.message : 'خطأ غير متوقع'
      )}`,
    };
  }
}
