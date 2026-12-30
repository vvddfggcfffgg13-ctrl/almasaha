import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../../_shared/media/globalSearch.ts';
import type { MultiSourceEnv } from '../../../_shared/encyclopedia/multiSource.ts';
import { handleAutonomousReviewQueueRequest } from '../../../_shared/encyclopedia/autonomousHandlers.ts';

type Env = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv;

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  return handleAutonomousReviewQueueRequest(context.request, context.env);
}
