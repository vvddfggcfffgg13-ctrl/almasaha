import { handleRelinkPoemsRequest } from '../../_shared/poets/handlers';
import type { AiRuntimeEnv } from '../../_shared/ai/types';

export const onRequestPost = async (context: { request: Request; env: AiRuntimeEnv }) =>
  handleRelinkPoemsRequest(context.request, context.env);
