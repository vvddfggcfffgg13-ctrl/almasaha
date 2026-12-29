import { handleNewsCoverTemplatesRequest } from '../../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../../_shared/news/vault.ts';

export const onRequest = async (context: { request: Request; env: NewsRuntimeEnv }) => {
  return handleNewsCoverTemplatesRequest(context.request, context.env);
};
