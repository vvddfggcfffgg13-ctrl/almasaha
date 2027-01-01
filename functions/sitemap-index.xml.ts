import {
  handleSitemapIndexResponse,
  headFromGetResponse,
  type SitemapEnv,
} from './_shared/seoSitemaps';

export async function onRequestGet(context: { env: SitemapEnv }): Promise<Response> {
  return handleSitemapIndexResponse(context.env);
}

export async function onRequestHead(context: { env: SitemapEnv }): Promise<Response> {
  return headFromGetResponse(await handleSitemapIndexResponse(context.env));
}
