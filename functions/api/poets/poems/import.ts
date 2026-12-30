import { handlePoetsPoemsImportRequest } from '../../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestPost = async (context: { request: Request; env: Record<string, string | undefined> }) =>
  handlePoetsPoemsImportRequest(context.request, context.env);
