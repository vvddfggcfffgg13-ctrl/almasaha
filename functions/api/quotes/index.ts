import type { AiRuntimeEnv } from '../../_shared/ai/types.ts';
import { handleQuoteCreateRequest, handleQuotesListRequest } from '../../_shared/platformUpgrade.ts';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleQuotesListRequest(context.request, context.env);
}

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }): Promise<Response> {
  return handleQuoteCreateRequest(context.request, context.env);
}
