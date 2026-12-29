import { handleAiModelsVerifyRequest } from '../../_shared/ai/handlers';
import type { AiRuntimeEnv } from '../../_shared/ai/types';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }) {
  return handleAiModelsVerifyRequest(context.request, context.env);
}
