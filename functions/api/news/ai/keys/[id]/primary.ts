import { handleNewsAiKeyPrimaryRequest } from '../../../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../../../_shared/news/vault.ts';

export const onRequestPost = async (context: {
  request: Request;
  env: NewsRuntimeEnv;
  params: { id?: string };
}) => {
  return handleNewsAiKeyPrimaryRequest(
    context.request,
    context.env,
    String(context.params?.id || '')
  );
};
