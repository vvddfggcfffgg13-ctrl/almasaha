import { handleEditorialStudioBatchRunRequest } from '../../../../_shared/editorialStudio/handlers.ts';
import type { StudioEnv } from '../../../../_shared/editorialStudio/studio.ts';

export async function onRequest(context: {
  request: Request;
  env: StudioEnv;
  params: { id?: string };
}): Promise<Response> {
  try {
    const batchId = String(context.params?.id || '').trim();
    if (!batchId) {
      return new Response(
        JSON.stringify({ ok: false, error: 'معرّف الدفعة مطلوب لتشغيلها.' }),
        { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }
    return await handleEditorialStudioBatchRunRequest(context.request, context.env, batchId);
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'تعذّر تشغيل دفعة الإنتاج التحريري.' }),
      { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
}
