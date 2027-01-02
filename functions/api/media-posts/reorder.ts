import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handleMediaPostsReorderRequest } from '../../_shared/platformUpgrade.ts';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleMediaPostsReorderRequest(context.request, context.env);
}
