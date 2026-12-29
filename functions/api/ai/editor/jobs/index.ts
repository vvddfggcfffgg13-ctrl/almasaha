import {
  handleEditorJobCreateRequest,
  handleEditorJobsListRequest,
} from '../../../../_shared/ai/handlers';
import type { AiRuntimeEnv } from '../../../../_shared/ai/types';

export async function onRequestGet(context: { request: Request; env: AiRuntimeEnv }) {
  return handleEditorJobsListRequest(context.request, context.env, {
    serverDrivenExecution: false,
  });
}

export async function onRequestPost(context: { request: Request; env: AiRuntimeEnv }) {
  return handleEditorJobCreateRequest(context.request, context.env, {
    serverDrivenExecution: false,
  });
}
