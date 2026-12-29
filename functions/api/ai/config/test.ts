import { handleAiConfigTestRequest } from '../../../_shared/ai/handlers';
import type { AiRuntimeEnv } from '../../../_shared/ai/types';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }) {
  return handleAiConfigTestRequest(context.request, context.env);
}
