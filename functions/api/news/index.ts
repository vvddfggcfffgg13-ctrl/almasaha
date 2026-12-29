import { handlePublicNewsListRequest } from '../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../_shared/news/vault.ts';

export const onRequestGet = async (context: { request: Request; env: NewsRuntimeEnv }) => {
  return handlePublicNewsListRequest(context.request, context.env);
};
