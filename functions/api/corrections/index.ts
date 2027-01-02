import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handleCorrectionsListRequest, handleCorrectionSubmitRequest } from '../../_shared/platformUpgrade.ts';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleCorrectionsListRequest(context.request, context.env);
}

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleCorrectionSubmitRequest(context.request, context.env);
}
