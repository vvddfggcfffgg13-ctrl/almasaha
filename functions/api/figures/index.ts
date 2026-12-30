import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handlePublicFiguresListRequest } from '../../_shared/encyclopedia/handlers.ts';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handlePublicFiguresListRequest(context.request, context.env);
}
