import { handleAiMonitorRequest } from '../../_shared/ai/handlers.ts';
import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';

export const onRequest = async (context: { request: Request; env: AiRuntimeEnv }) => {
  return handleAiMonitorRequest(context.request, context.env);
};
