import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handleVerificationSetRequest } from '../../_shared/platformUpgrade.ts';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleVerificationSetRequest(context.request, context.env);
}
