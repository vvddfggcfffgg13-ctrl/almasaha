import { handleMediaImportRequest, type MediaStudioEnv } from '../../_shared/media/handlers.ts';

export async function onRequestPost(context: {
  request: Request;
  env: MediaStudioEnv;
}): Promise<Response> {
  return handleMediaImportRequest(context.request, context.env);
}
