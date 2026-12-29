import { handleEditorialStudioBatchesRequest } from '../../../_shared/editorialStudio/handlers.ts';
import type { StudioEnv } from '../../../_shared/editorialStudio/studio.ts';

export async function onRequest(context: {
  request: Request;
  env: StudioEnv;
}): Promise<Response> {
  try {
    return await handleEditorialStudioBatchesRequest(context.request, context.env);
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'تعذّرت إدارة دفعات الإنتاج التحريري.' }),
      { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
}
