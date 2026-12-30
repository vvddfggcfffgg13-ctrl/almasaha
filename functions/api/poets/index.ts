import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handlePublicPoetsListRequest } from '../../_shared/poets/handlers.ts';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handlePublicPoetsListRequest(context.request, context.env);
}
