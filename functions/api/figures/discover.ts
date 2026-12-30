import { handleFiguresDiscoverRequest } from '../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestPost = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handleFiguresDiscoverRequest(context.request, context.env);
