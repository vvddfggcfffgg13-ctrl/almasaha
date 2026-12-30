import { handleFiguresSearchRequest } from '../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestPost = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handleFiguresSearchRequest(context.request, context.env);
