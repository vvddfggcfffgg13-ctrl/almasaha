import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../../_shared/media/globalSearch.ts';
import { handleEncyclopediaJobsRequest } from '../../../_shared/encyclopedia/handlers.ts';

export async function onRequest(context: { request: Request; env: AiRuntimeEnv & GlobalMediaRuntimeEnv }): Promise<Response> {
  return handleEncyclopediaJobsRequest(context.request, context.env);
}
