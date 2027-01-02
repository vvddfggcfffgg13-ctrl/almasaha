import type { AiRuntimeEnv } from '../../../_shared/ai/types.ts';
import { handleCorrectionReviewRequest } from '../../../_shared/platformUpgrade.ts';

export async function onRequestPost(context: {
  request: Request;
  env: AiRuntimeEnv;
  params: { id?: string };
}): Promise<Response> {
  return handleCorrectionReviewRequest(context.request, context.env, String(context.params.id || ''));
}
