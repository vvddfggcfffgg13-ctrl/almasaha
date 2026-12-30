import { handlePublicNewsDetailRequest } from '../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../_shared/news/vault.ts';

export const onRequestGet = async (context: {
  request: Request;
  env: NewsRuntimeEnv;
  params: { slug?: string };
}) => {
  try {
    return await handlePublicNewsDetailRequest(
      context.request,
      context.env,
      String(context.params?.slug || '')
    );
  } catch (err) {
    console.error('[api/news/[slug]] unhandled error:', err);
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'تعذّر تحميل تفاصيل الخبر مؤقتاً. يرجى المحاولة بعد قليل.',
      }),
      {
        status: 503,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  }
};
