import { handleAskAlmasahaRequest } from '../../_shared/ai/handlers';
import type { AiRuntimeEnv } from '../../_shared/ai/types';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }) {
  return handleAskAlmasahaRequest(context.request, context.env);
}
