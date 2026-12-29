import { handleNewsAdminConfigRequest } from '../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../_shared/news/vault.ts';

export const onRequest = async (context: { request: Request; env: NewsRuntimeEnv }) => {
  return handleNewsAdminConfigRequest(context.request, context.env);
};
