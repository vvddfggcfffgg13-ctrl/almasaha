import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../../_shared/media/globalSearch.ts';
import type { MultiSourceEnv } from '../../../_shared/encyclopedia/multiSource.ts';
import { handleAutonomousOverviewRequest } from '../../../_shared/encyclopedia/autonomousHandlers.ts';

type Env = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv & {
  ENCYCLOPEDIA_CRON_SECRET?: string;
  NEWS_CRON_SECRET?: string;
};

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  return handleAutonomousOverviewRequest(context.request, context.env);
}
