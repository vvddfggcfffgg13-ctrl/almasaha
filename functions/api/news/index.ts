import { handlePublicNewsListRequest } from '../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../_shared/news/vault.ts';

export const onRequestGet = async (context: { request: Request; env: NewsRuntimeEnv }) => {
  try {
    return await handlePublicNewsListRequest(context.request, context.env);
  } catch (err) {
    console.error('[api/news] unhandled error:', err);
    return new Response(
      JSON.stringify({
        ok: false,
        items: [],
        total: 0,
        error: 'تعذّر تحميل أخبار المساحة مؤقتاً. يرجى المحاولة بعد قليل.',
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
