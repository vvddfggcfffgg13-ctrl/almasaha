import type { AiRuntimeEnv } from '../../../../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../../../../_shared/media/globalSearch.ts';
import type { MultiSourceEnv } from '../../../../../_shared/encyclopedia/multiSource.ts';
import { handleAutonomousEngineRunRequest } from '../../../../../_shared/encyclopedia/autonomousHandlers.ts';

type Env = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv;

export async function onRequestPost(context: {
  request: Request;
  env: Env;
  params: Record<string, string | string[] | undefined>;
}): Promise<Response> {
  return handleAutonomousEngineRunRequest(context.request, context.env, String(context.params.engineId || ''));
}
