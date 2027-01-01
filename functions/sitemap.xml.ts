/**
 * Cloudflare Pages Function: Unified Dynamic XML Sitemap for ALMASAHA Magazine
 * Endpoint: https://almasaha.pages.dev/sitemap.xml
 *
 * Delegates to the shared sitemap engine (`_shared/seoSitemaps.ts`) so that
 * `/sitemap.xml` and `/sitemap-index.xml` always share the exact same canonical rules.
 */

import {
  handleUnifiedSitemapResponse,
  headFromGetResponse,
  type SitemapEnv,
} from './_shared/seoSitemaps';

export async function onRequestGet(context: { env: SitemapEnv }): Promise<Response> {
  return handleUnifiedSitemapResponse(context.env);
}

export async function onRequestHead(context: { env: SitemapEnv }): Promise<Response> {
  return headFromGetResponse(await handleUnifiedSitemapResponse(context.env));
}
