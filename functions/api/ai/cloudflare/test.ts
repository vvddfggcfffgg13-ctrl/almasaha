import { handleCloudflareAiTestRequest } from '../../../_shared/ai/handlers.ts';
import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';

export const onRequestPost = async (context: { request: Request; env: AiRuntimeEnv }) => {
  return handleCloudflareAiTestRequest(context.request, context.env);
};
