import { handlePoetsWorkItemRequest } from '../../../_shared/encyclopedia/separatedHandlers.ts';

export const onRequestPatch = async (context: { request: Request; env: Record<string, string | undefined>; params: { id: string } }) =>
  handlePoetsWorkItemRequest(context.request, context.env, String(context.params.id || ''));
export const onRequestPut = async (context: { request: Request; env: Record<string, string | undefined>; params: { id: string } }) =>
  handlePoetsWorkItemRequest(context.request, context.env, String(context.params.id || ''));
export const onRequestDelete = async (context: { request: Request; env: Record<string, string | undefined>; params: { id: string } }) =>
  handlePoetsWorkItemRequest(context.request, context.env, String(context.params.id || ''));
