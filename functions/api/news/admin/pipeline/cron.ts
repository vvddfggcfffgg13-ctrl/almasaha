import { handleNewsPipelineCronRequest } from '../../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../../_shared/news/vault.ts';

export const onRequestPost = async (context: { request: Request; env: NewsRuntimeEnv }) => {
  try {
    return await handleNewsPipelineCronRequest(context.request, context.env);
  } catch (err) {
    console.error('[api/news/admin/pipeline/cron] unhandled error:', err);
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'تعذّر تنفيذ دورة الجدولة التلقائية.',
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
