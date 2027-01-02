import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handleMediaPostDeleteRequest, handleMediaPostUpdateRequest } from '../../_shared/platformUpgrade.ts';

export async function onRequestPut(context: {
  request: Request;
  env: AiRuntimeEnv;
  params: { id?: string };
}): Promise<Response> {
  return handleMediaPostUpdateRequest(context.request, context.env, String(context.params.id || ''));
}

export async function onRequestDelete(context: {
  request: Request;
  env: AiRuntimeEnv;
  params: { id?: string };
}): Promise<Response> {
  return handleMediaPostDeleteRequest(context.request, context.env, String(context.params.id || ''));
}
