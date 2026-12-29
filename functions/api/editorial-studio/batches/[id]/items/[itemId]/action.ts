import { handleEditorialStudioBatchItemActionRequest } from '../../../../../../_shared/editorialStudio/handlers.ts';
import type { StudioEnv } from '../../../../../../_shared/editorialStudio/studio.ts';

export async function onRequest(context: {
  request: Request;
  env: StudioEnv;
  params: { id?: string; itemId?: string };
}): Promise<Response> {
  try {
    const batchId = String(context.params?.id || '').trim();
    const itemId = String(context.params?.itemId || '').trim();
    if (!batchId || !itemId) {
      return new Response(
        JSON.stringify({ ok: false, error: 'معرّف الدفعة ومعرّف المادة مطلوبان.' }),
        { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }
    return await handleEditorialStudioBatchItemActionRequest(
      context.request,
      context.env,
      batchId,
      itemId
    );
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'تعذّر تنفيذ الإجراء على المادة التحريرية.' }),
      { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
}
