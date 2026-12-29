import { handleAiImageConfigRequest, type MediaStudioEnv } from '../../../_shared/media/handlers.ts';

export const onRequestGet = async (context: { request: Request; env: MediaStudioEnv }) => {
  return handleAiImageConfigRequest(context.request, context.env);
};
