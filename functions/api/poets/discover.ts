import { handlePoetsDiscoverRequest } from '../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestPost = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handlePoetsDiscoverRequest(context.request, context.env);
