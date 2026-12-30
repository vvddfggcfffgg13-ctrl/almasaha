import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import { handlePoetsPoemPreviewRequest } from '../../../_shared/poets/handlers.ts';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handlePoetsPoemPreviewRequest(context.request, context.env);
}
