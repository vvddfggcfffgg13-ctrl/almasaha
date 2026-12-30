import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../_shared/media/globalSearch.ts';
import type { MultiSourceEnv } from '../../_shared/encyclopedia/multiSource.ts';
import { handleFiguresTaxonomyRequest } from '../../_shared/encyclopedia/enrichmentHandlers.ts';

type Env = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv;

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  return handleFiguresTaxonomyRequest(context.request, context.env);
}
