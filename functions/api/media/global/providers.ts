import { handleGlobalMediaProvidersRequest, type MediaStudioEnv } from '../../../_shared/media/handlers.ts';

export const onRequestGet = async (context: { request: Request; env: MediaStudioEnv }) => {
  return handleGlobalMediaProvidersRequest(context.request, context.env);
};
