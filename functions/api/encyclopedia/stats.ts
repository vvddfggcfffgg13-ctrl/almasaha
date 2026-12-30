import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handleEncyclopediaStatsRequest } from '../../_shared/encyclopedia/handlers.ts';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleEncyclopediaStatsRequest(context.request, context.env);
}
