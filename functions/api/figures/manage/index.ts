import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import { handleFiguresManageListOrCreateRequest } from '../../../_shared/encyclopedia/handlers.ts';

export async function onRequest(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleFiguresManageListOrCreateRequest(context.request, context.env);
}
