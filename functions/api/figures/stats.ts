import { handleFiguresStatsRequest } from '../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestGet = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handleFiguresStatsRequest(context.request, context.env);
