import type { BotRuntimeEnv } from '../../../../_shared/bot/auth.ts';
import { handleBotMediaUploadRequest } from '../../../../_shared/bot/handlers.ts';

export const onRequest = async (context: { request: Request; env: BotRuntimeEnv }) =>
  handleBotMediaUploadRequest(context.request, context.env);
