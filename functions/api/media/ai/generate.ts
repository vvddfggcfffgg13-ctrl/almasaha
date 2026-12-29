import { handleAiImageGenerateRequest, type MediaStudioEnv } from '../../../_shared/media/handlers.ts';

export const onRequestPost = async (context: { request: Request; env: MediaStudioEnv }) => {
  return handleAiImageGenerateRequest(context.request, context.env);
};
