import { handleFiguresWorksListOrCreateRequest } from '../../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestGet = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handleFiguresWorksListOrCreateRequest(context.request, context.env);
export const onRequestPost = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handleFiguresWorksListOrCreateRequest(context.request, context.env);
