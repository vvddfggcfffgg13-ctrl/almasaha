import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../_shared/media/globalSearch.ts';
import { handleEncyclopediaImportOneRequest } from '../../_shared/encyclopedia/handlers.ts';

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv & GlobalMediaRuntimeEnv }): Promise<Response> {
  return handleEncyclopediaImportOneRequest(context.request, context.env);
}
