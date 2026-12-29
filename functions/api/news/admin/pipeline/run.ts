import { handleNewsPipelineRunRequest } from '../../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../../_shared/news/vault.ts';

export const onRequestPost = async (context: { request: Request; env: NewsRuntimeEnv }) => {
  return handleNewsPipelineRunRequest(context.request, context.env);
};
