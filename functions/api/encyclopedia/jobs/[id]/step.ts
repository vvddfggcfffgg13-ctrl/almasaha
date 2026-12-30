import type { AiRuntimeEnv } from '../../../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../../../_shared/media/globalSearch.ts';
import { handleEncyclopediaJobStepRequest } from '../../../../_shared/encyclopedia/handlers.ts';

export async function onRequestPost(context: {
  request: Request;
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv;
  params: { id?: string };
}): Promise<Response> {
  return handleEncyclopediaJobStepRequest(context.request, context.env, context.params.id || '');
}
