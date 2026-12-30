import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../../_shared/media/globalSearch.ts';
import type { MultiSourceEnv } from '../../../_shared/encyclopedia/multiSource.ts';
import { handleReviewFigureRequest } from '../../../_shared/encyclopedia/enrichmentHandlers.ts';

type Env = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv;

export async function onRequestPatch(context: {
  request: Request;
  env: Env;
  params: Record<string, string | string[] | undefined>;
}): Promise<Response> {
  return handleReviewFigureRequest(context.request, context.env, String(context.params.id || ''));
}
