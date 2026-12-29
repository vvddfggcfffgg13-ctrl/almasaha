import { handleNewsItemActionRequest } from '../../../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../../../_shared/news/vault.ts';

export const onRequestPost = async (context: {
  request: Request;
  env: NewsRuntimeEnv;
  params: { id?: string };
}) => {
  return handleNewsItemActionRequest(
    context.request,
    context.env,
    String(context.params?.id || '')
  );
};
