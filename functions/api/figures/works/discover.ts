import { handleFiguresWorksDiscoverRequest } from '../../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestPost = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handleFiguresWorksDiscoverRequest(context.request, context.env);
