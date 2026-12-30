import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import { handleFiguresManageItemRequest } from '../../../_shared/encyclopedia/handlers.ts';

export async function onRequest(context: {
  request: Request;
  env: AiRuntimeEnv;
  params: { id?: string };
}): Promise<Response> {
  return handleFiguresManageItemRequest(context.request, context.env, context.params.id || '');
}
