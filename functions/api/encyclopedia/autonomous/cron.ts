import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../../_shared/media/globalSearch.ts';
import type { MultiSourceEnv } from '../../../_shared/encyclopedia/multiSource.ts';
import { handleAutonomousCronRequest } from '../../../_shared/encyclopedia/autonomousHandlers.ts';

type Env = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv & {
  ENCYCLOPEDIA_CRON_SECRET?: string;
  NEWS_CRON_SECRET?: string;
};

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  return handleAutonomousCronRequest(context.request, context.env);
}
