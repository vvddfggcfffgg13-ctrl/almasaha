import { handleNewsArchiveRestoreRequest } from '../../../../_shared/news/handlers.ts';
import type { NewsRuntimeEnv } from '../../../../_shared/news/vault.ts';

export async function onRequest(context: { request: Request; env: NewsRuntimeEnv }): Promise<Response> {
  return handleNewsArchiveRestoreRequest(context.request, context.env);
}
