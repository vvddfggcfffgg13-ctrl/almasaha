import { handleEditorialStudioConfigRequest } from '../../_shared/editorialStudio/handlers.ts';
import type { StudioEnv } from '../../_shared/editorialStudio/studio.ts';

export async function onRequest(context: {
  request: Request;
  env: StudioEnv;
}): Promise<Response> {
  try {
    return await handleEditorialStudioConfigRequest(context.request, context.env);
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'تعذّر قراءة أو حفظ إعدادات استوديو الإنتاج.' }),
      { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
}
