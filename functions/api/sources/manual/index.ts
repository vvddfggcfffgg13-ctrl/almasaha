import { handleManualSourcesRequest } from '../../../_shared/encyclopedia/manualSourcesHandlers.ts';
import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';

export async function onRequest(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleManualSourcesRequest(context.request, context.env);
}
