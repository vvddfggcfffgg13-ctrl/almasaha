import { handleManualSourceProbeRequest } from '../../../_shared/encyclopedia/manualSourcesHandlers.ts';
import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleManualSourceProbeRequest(context.request, context.env);
}
