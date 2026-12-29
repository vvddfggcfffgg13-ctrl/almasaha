import { handlePublicNewsCoverSvgRequest } from '../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../_shared/news/vault.ts';

export const onRequestGet = async (context: {
  request: Request;
  env: NewsRuntimeEnv;
  params: { slug?: string };
}) => {
  return handlePublicNewsCoverSvgRequest(
    context.request,
    context.env,
    String(context.params?.slug || '')
  );
};
