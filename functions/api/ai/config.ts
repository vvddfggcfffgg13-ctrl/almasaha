import { handleAiConfigRequest } from '../../_shared/ai/handlers';
import type { AiRuntimeEnv } from '../../_shared/ai/types';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }) {
  return handleAiConfigRequest(context.request, context.env);
}

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }) {
  return handleAiConfigRequest(context.request, context.env);
}

export async function onRequestPut(context: { request: Request; env: AiRuntimeEnv }) {
  return handleAiConfigRequest(context.request, context.env);
}

export async function onRequestPatch(context: { request: Request; env: AiRuntimeEnv }) {
  return handleAiConfigRequest(context.request, context.env);
}

export async function onRequestDelete(context: { request: Request; env: AiRuntimeEnv }) {
  return handleAiConfigRequest(context.request, context.env);
}
