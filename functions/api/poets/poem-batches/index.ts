import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import { handlePoemBatchesRequest } from '../../../_shared/poets/handlers.ts';

export async function onRequest(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handlePoemBatchesRequest(context.request, context.env);
}
