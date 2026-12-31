import type { BotRuntimeEnv } from '../../../_shared/bot/auth.ts';
import { handleBotHealthRequest } from '../../../_shared/bot/handlers.ts';

export const onRequest = async (context: { request: Request; env: BotRuntimeEnv }) =>
  handleBotHealthRequest(context.request, context.env);
