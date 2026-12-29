import { handleGlobalMediaTestRequest, type MediaStudioEnv } from '../../../_shared/media/handlers.ts';

export const onRequestPost = async (context: { request: Request; env: MediaStudioEnv }) => {
  return handleGlobalMediaTestRequest(context.request, context.env);
};
