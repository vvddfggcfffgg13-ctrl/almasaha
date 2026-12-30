import { handleFiguresJobStepRequest } from '../../../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestPost = async (context: { request: Request; env: Record<string, string | undefined>; params: { id: string } }) =>
  handleFiguresJobStepRequest(context.request, context.env, String(context.params.id || ''));
