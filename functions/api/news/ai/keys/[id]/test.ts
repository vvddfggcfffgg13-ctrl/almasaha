import { handleNewsAiTestRequest } from '../../../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../../../_shared/news/vault.ts';

export const onRequestPost = async (context: {
  request: Request;
  env: NewsRuntimeEnv;
  params: { id?: string };
}) => {
  return handleNewsAiTestRequest(
    context.request,
    context.env,
    undefined,
    String(context.params?.id || '')
  );
};
