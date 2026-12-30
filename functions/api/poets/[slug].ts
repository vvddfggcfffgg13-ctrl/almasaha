import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handlePublicPoetDetailRequest } from '../../_shared/poets/handlers.ts';

export async function onRequestGet(context: {
  request: Request;
  env: AiRuntimeEnv;
  params: { slug?: string };
}): Promise<Response> {
  return handlePublicPoetDetailRequest(context.request, context.env, context.params.slug || '');
}
