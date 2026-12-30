import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handlePublicFigureDetailRequest } from '../../_shared/encyclopedia/handlers.ts';

export async function onRequestGet(context: {
  request: Request;
  env: AiRuntimeEnv;
  params: { slug?: string };
}): Promise<Response> {
  return handlePublicFigureDetailRequest(context.request, context.env, context.params.slug || '');
}
