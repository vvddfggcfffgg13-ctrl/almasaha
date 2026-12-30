import { handlePoetsWorksDiscoverRequest } from '../../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestPost = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handlePoetsWorksDiscoverRequest(context.request, context.env);
