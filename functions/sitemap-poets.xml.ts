import {
  handleSitemapSegmentResponse,
  headFromGetResponse,
  type SitemapEnv,
} from './_shared/seoSitemaps';

export async function onRequestGet(context: { env: SitemapEnv }): Promise<Response> {
  return handleSitemapSegmentResponse(context.env, 'poets');
}

export async function onRequestHead(context: { env: SitemapEnv }): Promise<Response> {
  return headFromGetResponse(await handleSitemapSegmentResponse(context.env, 'poets'));
}
