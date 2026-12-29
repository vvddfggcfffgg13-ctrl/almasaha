import { handlePublicNewsDetailRequest } from '../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../_shared/news/vault.ts';

export const onRequestGet = async (context: {
  request: Request;
  env: NewsRuntimeEnv;
  params: { slug?: string };
}) => {
  return handlePublicNewsDetailRequest(
    context.request,
    context.env,
    String(context.params?.slug || '')
  );
};
