import type { AiRuntimeEnv } from '../../../../_shared/ai/types.ts';
import { handlePoetsBatchStepRequest } from '../../../../_shared/poets/handlers.ts';

export async function onRequestPost(context: {
  request: Request;
  env: AiRuntimeEnv;
  params: { id?: string };
}): Promise<Response> {
  return handlePoetsBatchStepRequest(context.request, context.env, context.params.id || '');
}
