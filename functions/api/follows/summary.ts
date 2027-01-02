import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handleFollowSummaryRequest } from '../../_shared/platformUpgrade.ts';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleFollowSummaryRequest(context.request, context.env);
}
