import { handleGlobalMediaValidateRequest, type MediaStudioEnv } from '../../../_shared/media/handlers.ts';

export const onRequestPost = async (context: { request: Request; env: MediaStudioEnv }) => {
  return handleGlobalMediaValidateRequest(context.request, context.env);
};
