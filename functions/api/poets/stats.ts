import { handlePoetsStatsRequest } from '../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestGet = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handlePoetsStatsRequest(context.request, context.env);
