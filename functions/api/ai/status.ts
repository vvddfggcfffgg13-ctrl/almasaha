import { handleAiStatusRequest } from '../../_shared/ai/handlers';
import type { AiRuntimeEnv } from '../../_shared/ai/types';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }) {
  return handleAiStatusRequest(context.request, context.env);
}
