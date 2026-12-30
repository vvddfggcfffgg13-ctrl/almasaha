import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import { handlePoetsManageListOrCreateRequest } from '../../../_shared/poets/handlers.ts';

export async function onRequest(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handlePoetsManageListOrCreateRequest(context.request, context.env);
}
