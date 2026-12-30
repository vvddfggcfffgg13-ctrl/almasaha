import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import { handlePoetsBatchesRequest } from '../../../_shared/poets/handlers.ts';

export async function onRequest(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handlePoetsBatchesRequest(context.request, context.env);
}
