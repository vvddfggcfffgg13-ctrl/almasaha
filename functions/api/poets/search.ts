import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handlePoetsSearchRequest } from '../../_shared/poets/handlers.ts';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handlePoetsSearchRequest(context.request, context.env);
}
