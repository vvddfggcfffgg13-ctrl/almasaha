import type { BotRuntimeEnv } from '../../../../_shared/bot/auth.ts';
import { handleBotImportValidateRequest } from '../../../../_shared/bot/handlers.ts';

export const onRequest = async (context: { request: Request; env: BotRuntimeEnv }) =>
  handleBotImportValidateRequest(context.request, context.env);
