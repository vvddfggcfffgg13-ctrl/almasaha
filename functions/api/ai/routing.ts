import { handleAiRoutingRequest } from '../../_shared/ai/handlers.ts';
import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';

export const onRequest = async (context: { request: Request; env: AiRuntimeEnv }) => {
  return handleAiRoutingRequest(context.request, context.env);
};
