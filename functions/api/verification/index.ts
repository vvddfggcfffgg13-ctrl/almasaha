import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handleVerificationListRequest } from '../../_shared/platformUpgrade.ts';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleVerificationListRequest(context.request, context.env);
}
