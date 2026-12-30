import { handleNewsAdminOverviewRequest } from '../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../_shared/news/vault.ts';

export const onRequestGet = async (context: { request: Request; env: NewsRuntimeEnv }) => {
  try {
    return await handleNewsAdminOverviewRequest(context.request, context.env);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[api/news/admin/overview] unhandled error:', msg);
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'حدث خطأ داخلي أثناء قراءة بيانات غرفة أخبار المساحة. يرجى إعادة المحاولة.',
      }),
      {
        status: 503,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }
};
