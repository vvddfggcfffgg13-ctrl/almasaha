import { handlePoetsPoemsDiscoverRequest } from '../../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestPost = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handlePoetsPoemsDiscoverRequest(context.request, context.env);
