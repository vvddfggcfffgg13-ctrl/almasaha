import { handleEditorialStudioOverviewRequest } from '../../_shared/editorialStudio/handlers.ts';
import type { StudioEnv } from '../../_shared/editorialStudio/studio.ts';

export async function onRequest(context: {
  request: Request;
  env: StudioEnv;
}): Promise<Response> {
  try {
    return await handleEditorialStudioOverviewRequest(context.request, context.env, {
      schedulerRunning: false,
    });
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'تعذّر تحميل استوديو الإنتاج التحريري.' }),
      { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
}
