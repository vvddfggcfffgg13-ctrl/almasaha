import type { AiRuntimeEnv } from '../../../../_shared/ai/types.ts';
import { handlePoemBatchStepRequest } from '../../../../_shared/poets/handlers.ts';

export async function onRequestPost(context: {
  request: Request;
  env: AiRuntimeEnv;
  params: { id?: string };
}): Promise<Response> {
  return handlePoemBatchStepRequest(context.request, context.env, context.params.id || '');
}
