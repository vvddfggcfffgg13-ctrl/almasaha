import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handleEncyclopediaReconcileRequest } from '../../_shared/encyclopedia/handlers.ts';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleEncyclopediaReconcileRequest(context.request, context.env);
}
