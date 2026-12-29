import { handleFounderMediaLibraryItemRequest, type MediaStudioEnv } from '../../../_shared/media/handlers.ts';

export const onRequestPost = async (context: {
  request: Request;
  env: MediaStudioEnv;
  params: { id?: string };
}) => {
  return handleFounderMediaLibraryItemRequest(context.request, context.env, String(context.params?.id || ''));
};

export const onRequestPatch = async (context: {
  request: Request;
  env: MediaStudioEnv;
  params: { id?: string };
}) => {
  return handleFounderMediaLibraryItemRequest(context.request, context.env, String(context.params?.id || ''));
};

export const onRequestPut = async (context: {
  request: Request;
  env: MediaStudioEnv;
  params: { id?: string };
}) => {
  return handleFounderMediaLibraryItemRequest(context.request, context.env, String(context.params?.id || ''));
};

export const onRequestDelete = async (context: {
  request: Request;
  env: MediaStudioEnv;
  params: { id?: string };
}) => {
  return handleFounderMediaLibraryItemRequest(context.request, context.env, String(context.params?.id || ''));
};
