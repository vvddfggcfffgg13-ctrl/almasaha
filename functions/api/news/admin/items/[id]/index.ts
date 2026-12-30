import { handleNewsAdminItemGetRequest } from '../../../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../../../_shared/news/vault.ts';

export const onRequestGet = async (context: {
  request: Request;
  env: NewsRuntimeEnv;
  params: { id?: string };
}) => {
  try {
    return await handleNewsAdminItemGetRequest(
      context.request,
      context.env,
      context.params?.id || ''
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[api/news/admin/items/:id] unhandled error:', msg);
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'تعذّر قراءة بيانات الخبر الكاملة من الخادم.',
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
