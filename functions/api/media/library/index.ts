import { handleFounderMediaLibraryRequest, type MediaStudioEnv } from '../../../_shared/media/handlers.ts';

export const onRequestGet = async (context: { request: Request; env: MediaStudioEnv }) => {
  return handleFounderMediaLibraryRequest(context.request, context.env);
};

export const onRequestPost = async (context: { request: Request; env: MediaStudioEnv }) => {
  return handleFounderMediaLibraryRequest(context.request, context.env);
};
