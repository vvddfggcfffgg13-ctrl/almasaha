import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import { handlePoetsManageItemRequest } from '../../../_shared/poets/handlers.ts';

export async function onRequest(context: {
  request: Request;
  env: AiRuntimeEnv;
  params: { id?: string };
}): Promise<Response> {
  return handlePoetsManageItemRequest(context.request, context.env, context.params.id || '');
}
