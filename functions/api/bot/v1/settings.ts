import type { BotRuntimeEnv } from '../../../_shared/bot/auth.ts';
import { handleBotSettingsRequest } from '../../../_shared/bot/handlers.ts';

export const onRequest = async (context: { request: Request; env: BotRuntimeEnv }) =>
  handleBotSettingsRequest(context.request, context.env);
