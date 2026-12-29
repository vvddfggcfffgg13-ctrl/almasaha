import { handleEditorJobCancelRequest } from '../../../../../_shared/ai/handlers';
import type { AiRuntimeEnv } from '../../../../../_shared/ai/types';

export async function onRequestPost(context: {
  request: Request;
  env: AiRuntimeEnv;
  params: { id?: string | string[] };
}) {
  const id = Array.isArray(context.params?.id)
    ? context.params.id[0] ?? ''
    : context.params?.id ?? '';
  return handleEditorJobCancelRequest(context.request, context.env, id);
}
