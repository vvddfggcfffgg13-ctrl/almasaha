import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../../_shared/media/globalSearch.ts';
import type { MultiSourceEnv } from '../../../_shared/encyclopedia/multiSource.ts';
import { handleAutonomousReviewActionRequest } from '../../../_shared/encyclopedia/autonomousHandlers.ts';

type Env = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv;

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  return handleAutonomousReviewActionRequest(context.request, context.env);
}
