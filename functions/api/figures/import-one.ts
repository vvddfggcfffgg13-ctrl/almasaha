import { handleFiguresImportOneRequest } from '../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestPost = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handleFiguresImportOneRequest(context.request, context.env);
