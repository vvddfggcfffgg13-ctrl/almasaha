import { handleNewsAiKeyItemRequest } from '../../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../../_shared/news/vault.ts';

export const onRequest = async (context: {
  request: Request;
  env: NewsRuntimeEnv;
  params: { id?: string };
}) => {
  return handleNewsAiKeyItemRequest(context.request, context.env, String(context.params?.id || ''));
};
