import { handleGlobalMediaSearchRequest, type MediaStudioEnv } from '../../../_shared/media/handlers.ts';

export const onRequestPost = async (context: { request: Request; env: MediaStudioEnv }) => {
  return handleGlobalMediaSearchRequest(context.request, context.env);
};
