import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handlePoetsSourceStatusRequest } from '../../_shared/poets/handlers.ts';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handlePoetsSourceStatusRequest(context.request, context.env);
}
