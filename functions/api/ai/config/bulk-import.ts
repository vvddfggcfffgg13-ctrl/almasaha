import { handleAiConfigBulkImportRequest } from '../../../_shared/ai/handlers';
import type { AiRuntimeEnv } from '../../../_shared/ai/types';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }) {
  return handleAiConfigBulkImportRequest(context.request, context.env);
}
