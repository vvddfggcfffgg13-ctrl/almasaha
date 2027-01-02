import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handleMediaPostCreateRequest, handleMediaPostsListRequest } from '../../_shared/platformUpgrade.ts';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleMediaPostsListRequest(context.request, context.env);
}

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleMediaPostCreateRequest(context.request, context.env);
}
