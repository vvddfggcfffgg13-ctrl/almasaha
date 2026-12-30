import { handlePublicNewsCoverImageRequest } from '../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../_shared/news/vault.ts';

export const onRequestGet = async (context: {
  request: Request;
  env: NewsRuntimeEnv;
  params: { slug?: string };
}) => {
  try {
    return await handlePublicNewsCoverImageRequest(
      context.request,
      context.env,
      String(context.params?.slug || '')
    );
  } catch (err) {
    console.error('[api/news/[slug]/cover] unhandled error:', err);
    return new Response('Cover temporarily unavailable', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
};
