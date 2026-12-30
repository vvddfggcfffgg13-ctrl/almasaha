import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../../../_shared/media/globalSearch.ts';
import type { MultiSourceEnv } from '../../../_shared/encyclopedia/multiSource.ts';
import { handleAutonomousMasterToggleRequest } from '../../../_shared/encyclopedia/autonomousHandlers.ts';

type Env = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv;

export async function onRequestPatch(context: { request: Request; env: Env }): Promise<Response> {
  return handleAutonomousMasterToggleRequest(context.request, context.env);
}
