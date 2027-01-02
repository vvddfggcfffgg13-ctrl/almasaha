import { handleSiteControlRequest } from '../_shared/siteControl.ts';
import type { AiRuntimeEnv } from '../_shared/ai/types.ts';

interface PagesContext {
  request: Request;
  env: AiRuntimeEnv;
}

export const onRequest = (ctx: PagesContext) => handleSiteControlRequest(ctx.request, ctx.env);
