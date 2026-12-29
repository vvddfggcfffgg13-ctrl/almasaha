import { handleNewsPipelineCronRequest } from '../../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../../_shared/news/vault.ts';

export const onRequestPost = async (context: { request: Request; env: NewsRuntimeEnv }) => {
  return handleNewsPipelineCronRequest(context.request, context.env);
};
