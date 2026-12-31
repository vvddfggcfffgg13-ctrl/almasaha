import type { BotRuntimeEnv } from '../../../../_shared/bot/auth.ts';
import { handleBotImportRequest } from '../../../../_shared/bot/handlers.ts';

export const onRequest = async (context: { request: Request; env: BotRuntimeEnv }) =>
  handleBotImportRequest(context.request, context.env);
