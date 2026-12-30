/**
 * ALMASAHA AI Image Generation & Editing Service (Founder-only via API handlers).
 *
 * Supports BOTH:
 *   1. Cloudflare Workers AI — `@cf/black-forest-labs/flux-1-schnell` (server-only env vars)
 *   2. Google Gemini — `gemini-3.1-flash-lite-image` & `gemini-nano-banana-3`
 *
 * STRICT CLEAN-IMAGE GUARANTEE:
 *   Every generated image is explicitly instructed to be a clean standalone photograph
 *   or artwork — NO text inside image, NO Arabic headlines, NO news cards, NO logos,
 *   NO frames, NO borders, NO watermarks, NO poster templates.
 *   Arabic headlines are always overlaid programmatically via Cover Studio.
 *
 * HONESTY & SEPARATION GUARANTEE:
 *   - Never routes image generation requests to text models.
 *   - Never returns simulated, stock, or fake placeholder images when credentials are missing.
 *   - Always marks generated images with `rightsCategory: 'ai_generated'` and disclosureLabel.
 */

import { GoogleGenAI } from '@google/genai';
import { resolveCredentialChain, type VaultAuthContext } from '../ai/vault.ts';
import {
  CLOUDFLARE_DEFAULT_IMAGE_MODEL,
  CLOUDFLARE_IMAGE_MODEL_META,
  CloudflareAiError,
  getCloudflareAiConfig,
  readAiRoutingPrefs,
  recordProviderOutcome,
  runCloudflareImageGeneration,
  sanitizeCloudflareError,
} from '../ai/cloudflare.ts';
import { recordAiOperation } from '../ai/usageMonitor.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import type {
  AiGeneratedImageResult,
  AiImageAspectRatio,
  AiImageConfigStatus,
  AiImageGenerationRequest,
  AiImageGenerationResponse,
  AiImageModelId,
  AiImageType,
} from '../../../src/lib/mediaStudioTypes.ts';

const DISCLOSURE_LABEL =
  'صورة مولّدة بالذكاء الاصطناعي (ليست توثيقاً فوتوغرافياً لحدث واقعي)';

const IMAGE_MODELS: AiImageConfigStatus['supportedModels'] = [
  {
    ...CLOUDFLARE_IMAGE_MODEL_META,
    provider: 'cloudflare',
  },
  {
    id: 'gemini-3.1-flash-lite-image',
    label: 'Gemini 3.1 Flash Lite Image',
    description: 'سريع ومتوازن لتوليد وتحرير الصور التحريرية النظيفة بجودة عالية.',
    provider: 'gemini',
    paidKeyRequired: true,
    supportsSizes: ['1K'],
  },
  {
    id: 'gemini-nano-banana-3',
    label: 'Gemini Nano Banana 3 (فائق الدقة)',
    description: 'جودة احترافية أعلى مع دعم دقة 1K و2K و4K ومشاهد فوتوغرافية معقّدة.',
    provider: 'gemini',
    paidKeyRequired: true,
    supportsSizes: ['1K', '2K', '4K'],
  },
];

const IMAGE_TYPE_HINTS: Record<AiImageType, string> = {
  photorealistic: 'Ultra-realistic candid photograph shot on 35mm full-frame camera, natural grain, authentic lighting',
  journalistic_editorial: 'Authentic editorial photojournalism style, candid composition, neutral realistic color grading',
  documentary: 'Documentary photography aesthetic, truthful natural atmosphere, crisp environmental details',
  cultural: 'Thoughtful cultural editorial photography with rich textures and authentic regional atmosphere',
  historical_art: 'Museum-quality historical fine art visual aesthetic, timeless archival lighting and texture',
  architectural: 'Fine architectural photography, crisp geometric lines, natural golden or diffused daylight',
  nature: 'Atmospheric fine-art nature photography, wide dynamic range, serene realistic detail',
  philosophical: 'Minimalist contemplative fine-art photograph evoking solitude, thought, and quiet depth',
  symbolic: 'Poetic symbolic editorial visual art, restrained palette, refined metaphor without clichés',
  scientific_illustration: 'Clean realistic scientific editorial illustration, precise visual clarity, zero embedded labels',
  literary_poetic: 'Evocative literary atmospheric photograph, gentle mood, poetic light and shadow',
  abstract: 'Refined museum-grade abstract visual composition, balanced color theory, painterly texture',
};

const CLEAN_IMAGE_SUFFIX =
  'CRITICAL OUTPUT RULES: Produce ONLY a single clean, standalone visual image. ' +
  'NO text, NO Arabic or English words, NO letters, NO numbers, NO captions, NO headlines, ' +
  'NO logos, NO watermarks, NO signatures, NO borders, NO frames, NO UI cards, NO news banners, ' +
  'NO magazine covers, NO collage layouts, NO poster templates. Full-bleed edge-to-edge clean visual only.';

const SUPPORTED_ASPECTS = new Set<AiImageAspectRatio>(['16:9', '4:3', '3:2', '1:1', '3:4', '9:16']);

export async function resolveImageGenCredential(
  env: AiRuntimeEnv & { NEWS_GEMINI_API_KEY?: string },
  vaultAuth?: VaultAuthContext
): Promise<{ apiKey: string | null; source: AiImageConfigStatus['source'] }> {
  const envGemini = (env.GEMINI_API_KEY || '').trim();
  if (envGemini) return { apiKey: envGemini, source: 'env_gemini' };

  const envNews = (env.NEWS_GEMINI_API_KEY || '').trim();
  if (envNews) return { apiKey: envNews, source: 'env_news' };

  try {
    const { chain } = await resolveCredentialChain(env, vaultAuth);
    const geminiCred = chain.find((c) => c.provider === 'gemini' && c.apiKey?.trim());
    if (geminiCred?.apiKey) return { apiKey: geminiCred.apiKey.trim(), source: 'vault' };
  } catch {
    // Vault may be empty or unreachable
  }

  return { apiKey: null, source: 'none' };
}

export async function getAiImageConfigStatus(
  env: AiRuntimeEnv & { NEWS_GEMINI_API_KEY?: string },
  vaultAuth?: VaultAuthContext
): Promise<AiImageConfigStatus> {
  const cfCfg = getCloudflareAiConfig(env);
  const geminiCred = await resolveImageGenCredential(env, vaultAuth);
  const routing = await readAiRoutingPrefs(env).catch(() => null);
  const preferred = routing?.imageProvider === 'gemini' ? 'gemini' : 'cloudflare';

  let activeProvider: 'cloudflare' | 'gemini' | 'none' = 'none';
  let source: AiImageConfigStatus['source'] = 'none';
  let defaultModel: AiImageModelId = CLOUDFLARE_DEFAULT_IMAGE_MODEL;

  if (preferred === 'cloudflare' && cfCfg.configured) {
    activeProvider = 'cloudflare';
    source = 'env_cloudflare';
    defaultModel = CLOUDFLARE_DEFAULT_IMAGE_MODEL;
  } else if (preferred === 'gemini' && geminiCred.apiKey) {
    activeProvider = 'gemini';
    source = geminiCred.source;
    defaultModel = 'gemini-3.1-flash-lite-image';
  } else if (cfCfg.configured) {
    activeProvider = 'cloudflare';
    source = 'env_cloudflare';
    defaultModel = CLOUDFLARE_DEFAULT_IMAGE_MODEL;
  } else if (geminiCred.apiKey) {
    activeProvider = 'gemini';
    source = geminiCred.source;
    defaultModel = 'gemini-3.1-flash-lite-image';
  }

  const configured = cfCfg.configured || Boolean(geminiCred.apiKey);
  const note =
    activeProvider === 'cloudflare' && geminiCred.apiKey
      ? 'Cloudflare Workers AI (FLUX.1 Schnell) وGoogle Gemini متصلان لتوليد الصور النظيفة مع تبديل تلقائي بين نماذج الصور فقط.'
      : activeProvider === 'cloudflare'
      ? 'Cloudflare Workers AI (FLUX.1 Schnell) متصل على الخادم لتوليد الصور النظيفة. لتفعيل تعديل الصور بالذكاء الاصطناعي أضف GEMINI_API_KEY.'
      : activeProvider === 'gemini'
      ? 'مفتاح Gemini متصل على الخادم لتوليد الصور. يمكنك أيضاً إضافة CLOUDFLARE_ACCOUNT_ID وCLOUDFLARE_API_TOKEN لتفعيل FLUX.1 Schnell.'
      : 'لا يوجد مزوّد توليد صور مفعّل على الخادم حالياً. أضف CLOUDFLARE_ACCOUNT_ID وCLOUDFLARE_API_TOKEN (لـ FLUX.1 Schnell) أو GEMINI_API_KEY (يفضّل خطة مدفوعة).';

  return {
    configured,
    source,
    defaultModel,
    activeProvider,
    cloudflareConfigured: cfCfg.configured,
    geminiConfigured: Boolean(geminiCred.apiKey),
    supportedModels: IMAGE_MODELS,
    envVarName: 'CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN / GEMINI_API_KEY',
    note,
  };
}

export function buildCleanImagePrompt(req: AiImageGenerationRequest): string {
  const parts: string[] = [];
  const imageType: AiImageType = req.imageType || 'photorealistic';
  parts.push(IMAGE_TYPE_HINTS[imageType] || IMAGE_TYPE_HINTS.photorealistic);

  if (req.mode === 'from_content' && req.contentContext?.title) {
    const cType = req.contentContext.contentType || 'article';
    const ctxSnippet = (req.contentContext.body || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    parts.push(
      `Editorial visual concept representing this Arabic ${cType}: "${req.contentContext.title.trim()}".` +
        (ctxSnippet ? ` Context summary: "${ctxSnippet}".` : '')
    );
  }

  const userPrompt = (req.prompt || '').trim();
  if (userPrompt) {
    parts.push(`Scene description: ${userPrompt}`);
  }

  if (req.artStyle?.trim()) parts.push(`Artistic style: ${req.artStyle.trim()}`);
  if (req.cameraAngle?.trim()) parts.push(`Camera angle & framing: ${req.cameraAngle.trim()}`);
  if (req.lighting?.trim()) parts.push(`Lighting: ${req.lighting.trim()}`);
  if (req.colorPalette?.trim()) parts.push(`Color palette: ${req.colorPalette.trim()}`);
  if (req.mood?.trim()) parts.push(`Mood & atmosphere: ${req.mood.trim()}`);
  if (req.background?.trim()) parts.push(`Background: ${req.background.trim()}`);

  if (req.realismLevel === 'high') {
    parts.push('Realism: maximum photographic realism, natural optical depth of field, authentic textures.');
  } else if (req.realismLevel === 'stylized') {
    parts.push('Realism: tasteful fine-art stylized editorial interpretation.');
  }

  if (req.aspectRatio && SUPPORTED_ASPECTS.has(req.aspectRatio)) {
    parts.push(`Composition framing hint: ${req.aspectRatio} aspect ratio.`);
  }

  parts.push(CLEAN_IMAGE_SUFFIX);
  return parts.join('\n');
}

function sanitizeKeyError(msg: string, secret: string, env?: AiRuntimeEnv): string {
  let clean = msg || 'فشل توليد الصورة.';
  if (secret && secret.length > 6) {
    clean = clean.split(secret).join('[REDACTED]');
  }
  clean = clean.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
  return sanitizeCloudflareError(clean, env).slice(0, 420);
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const m = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) return null;
  const mimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  return { mimeType, base64: m[2] };
}

function isCloudflareImageModel(model?: string): boolean {
  return model === CLOUDFLARE_DEFAULT_IMAGE_MODEL;
}

async function generateWithCloudflareFlux(params: {
  env: AiRuntimeEnv;
  promptUsed: string;
  count: number;
  aspectRatio: AiImageAspectRatio;
  imageType: AiImageType;
  steps?: number;
  seed?: number;
}): Promise<AiImageGenerationResponse> {
  const settled = await Promise.allSettled(
    Array.from({ length: params.count }, async (_, idx): Promise<AiGeneratedImageResult> => {
      const variationPrompt =
        params.count > 1
          ? `${params.promptUsed}\nVariation #${idx + 1}: distinct photographic framing and subtle lighting nuance.`
          : params.promptUsed;
      const res = await runCloudflareImageGeneration({
        env: params.env,
        prompt: variationPrompt,
        model: CLOUDFLARE_DEFAULT_IMAGE_MODEL,
        steps: params.steps,
        seed: typeof params.seed === 'number' ? params.seed + idx : undefined,
      });
      return {
        id: `cfimg_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
        dataUrl: res.dataUrl,
        mimeType: res.mimeType,
        model: CLOUDFLARE_DEFAULT_IMAGE_MODEL,
        promptUsed: params.promptUsed,
        aspectRatio: params.aspectRatio,
        imageType: params.imageType,
        createdAt: new Date().toISOString(),
        rightsCategory: 'ai_generated',
        disclosureLabel: DISCLOSURE_LABEL,
      };
    })
  );

  const images: AiGeneratedImageResult[] = [];
  const errors: string[] = [];
  for (const s of settled) {
    if (s.status === 'fulfilled') images.push(s.value);
    else {
      const msg =
        s.reason instanceof CloudflareAiError
          ? s.reason.message
          : sanitizeCloudflareError(
              s.reason instanceof Error ? s.reason.message : String(s.reason),
              params.env
            );
      errors.push(msg);
    }
  }

  if (images.length === 0) {
    return {
      ok: false,
      images: [],
      promptUsed: params.promptUsed,
      modelUsed: CLOUDFLARE_DEFAULT_IMAGE_MODEL,
      providerUsed: 'cloudflare',
      error: errors[0] || 'تعذّر توليد الصورة عبر Cloudflare Workers AI.',
    };
  }

  return {
    ok: true,
    images,
    promptUsed: params.promptUsed,
    modelUsed: CLOUDFLARE_DEFAULT_IMAGE_MODEL,
    providerUsed: 'cloudflare',
    ...(errors.length > 0
      ? { error: `تم توليد ${images.length} من ${params.count} صورة. فشل الباقي: ${errors[0]}` }
      : {}),
  };
}

async function generateWithGeminiImage(params: {
  apiKey: string;
  env: AiRuntimeEnv;
  model: 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-3';
  req: AiImageGenerationRequest;
  promptUsed: string;
  aspectRatio: AiImageAspectRatio;
  imageType: AiImageType;
  count: number;
  parsedSource: { mimeType: string; base64: string } | null;
}): Promise<AiImageGenerationResponse> {
  const ai = new GoogleGenAI({
    apiKey: params.apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const responseFormat: Record<string, unknown> = {
    type: 'image',
    aspect_ratio: params.aspectRatio,
  };
  if (
    params.model === 'gemini-nano-banana-3' &&
    params.req.imageSize &&
    ['1K', '2K', '4K'].includes(params.req.imageSize)
  ) {
    responseFormat.image_size = params.req.imageSize;
  }

  const generateSingle = async (idx: number): Promise<AiGeneratedImageResult> => {
    const inputPayload = params.parsedSource
      ? [
          { type: 'image' as const, data: params.parsedSource.base64, mime_type: params.parsedSource.mimeType },
          {
            type: 'text' as const,
            text: `Edit this image carefully according to this instruction while preserving other elements as much as possible: ${params.req.prompt.trim()}\n${CLEAN_IMAGE_SUFFIX}`,
          },
        ]
      : params.count > 1
      ? `${params.promptUsed}\nVariation #${idx + 1}: distinct photographic framing and subtle lighting nuance.`
      : params.promptUsed;

    const interaction = await ai.interactions.create({
      model: params.model,
      input: inputPayload,
      response_format: responseFormat as never,
      store: false,
    });

    const outImg = interaction.output_image;
    let b64 = outImg?.data;
    let mime = outImg?.mime_type || 'image/png';

    if (!b64 && Array.isArray(interaction.steps)) {
      for (const step of interaction.steps) {
        if (step.type === 'model_output' && Array.isArray(step.content)) {
          for (const block of step.content) {
            if (block.type === 'image' && block.data) {
              b64 = block.data;
              mime = block.mime_type || 'image/png';
              break;
            }
          }
        }
        if (b64) break;
      }
    }

    if (!b64) {
      throw new Error('لم يُعِد النموذج بيانات صورة صالحة. قد يكون الوصف مرفوضاً أو النموذج غير متاح لهذا المفتاح.');
    }

    return {
      id: `aigen_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      dataUrl: `data:${mime};base64,${b64}`,
      mimeType: mime,
      model: params.model,
      promptUsed: params.promptUsed,
      aspectRatio: params.aspectRatio,
      imageType: params.imageType,
      createdAt: new Date().toISOString(),
      rightsCategory: 'ai_generated',
      disclosureLabel: DISCLOSURE_LABEL,
    };
  };

  try {
    const settled = await Promise.allSettled(
      Array.from({ length: params.count }, (_, idx) => generateSingle(idx))
    );
    const images: AiGeneratedImageResult[] = [];
    const errors: string[] = [];
    for (const s of settled) {
      if (s.status === 'fulfilled') images.push(s.value);
      else errors.push(sanitizeKeyError(s.reason instanceof Error ? s.reason.message : String(s.reason), params.apiKey, params.env));
    }

    if (images.length === 0) {
      const combinedErr = errors[0] || 'تعذّر توليد الصورة.';
      const isQuotaOrBilling = /429|RESOURCE_EXHAUSTED|quota|billing|403|PERMISSION_DENIED/i.test(combinedErr);
      return {
        ok: false,
        images: [],
        promptUsed: params.promptUsed,
        modelUsed: params.model,
        providerUsed: 'gemini',
        requiresPaidKey: isQuotaOrBilling,
        error: isQuotaOrBilling
          ? `رفضت خدمة Gemini توليد الصورة (${combinedErr}). تأكد أن المفتاح مفعّل بالفوترة (Paid Tier) وله صلاحية الوصول إلى ${params.model}.`
          : combinedErr,
      };
    }

    return {
      ok: true,
      images,
      promptUsed: params.promptUsed,
      modelUsed: params.model,
      providerUsed: 'gemini',
      ...(errors.length > 0
        ? { error: `تم توليد ${images.length} من ${params.count} صورة. فشل الباقي: ${errors[0]}` }
        : {}),
    };
  } catch (err) {
    return {
      ok: false,
      images: [],
      promptUsed: params.promptUsed,
      modelUsed: params.model,
      providerUsed: 'gemini',
      error: sanitizeKeyError(err instanceof Error ? err.message : String(err), params.apiKey, params.env),
    };
  }
}

export async function generateOrEditAiImages(
  req: AiImageGenerationRequest,
  env: AiRuntimeEnv & { NEWS_GEMINI_API_KEY?: string },
  vaultAuth?: VaultAuthContext
): Promise<AiImageGenerationResponse> {
  const aspectRatio: AiImageAspectRatio =
    req.aspectRatio && SUPPORTED_ASPECTS.has(req.aspectRatio) ? req.aspectRatio : '16:9';
  const imageType: AiImageType = req.imageType || 'photorealistic';
  const count = Math.max(1, Math.min(4, Number(req.count || 1)));
  const promptUsed = buildCleanImagePrompt(req);

  const cfCfg = getCloudflareAiConfig(env);
  const geminiCred = await resolveImageGenCredential(env, vaultAuth);
  const routing = await readAiRoutingPrefs(env).catch(() => null);
  const allowFallback = routing?.autoFallback !== false;

  const explicitModel = req.model;
  const geminiModel: 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-3' =
    explicitModel === 'gemini-nano-banana-3' ? 'gemini-nano-banana-3' : 'gemini-3.1-flash-lite-image';

  // Determine strict image-model execution order (NEVER route image tasks to text models!)
  let primaryProvider: 'cloudflare' | 'gemini';
  if (req.mode === 'edit') {
    // FLUX.1 Schnell is text-to-image; image editing uses Gemini image models exclusively
    primaryProvider = 'gemini';
  } else if (isCloudflareImageModel(explicitModel)) {
    primaryProvider = 'cloudflare';
  } else if (explicitModel === 'gemini-3.1-flash-lite-image' || explicitModel === 'gemini-nano-banana-3') {
    primaryProvider = 'gemini';
  } else {
    const imgRoute = routing?.taskRoutes?.image?.provider;
    if (imgRoute === 'gemini' || imgRoute === 'cloudflare') {
      primaryProvider = imgRoute;
    } else {
      primaryProvider = routing?.imageProvider === 'gemini' ? 'gemini' : 'cloudflare';
    }
  }

  const defaultReportedModel: AiImageModelId =
    primaryProvider === 'cloudflare' ? CLOUDFLARE_DEFAULT_IMAGE_MODEL : geminiModel;

  if (!req.prompt?.trim() && !req.contentContext?.title?.trim()) {
    return {
      ok: false,
      images: [],
      promptUsed,
      modelUsed: defaultReportedModel,
      providerUsed: primaryProvider,
      error: 'يرجى إدخال وصف الصورة أو توفير عنوان/محتوى المادة لتوليد الصورة.',
    };
  }

  const parsedSource = req.mode === 'edit' && req.sourceImageDataUrl ? parseDataUrl(req.sourceImageDataUrl) : null;
  if (req.mode === 'edit' && !parsedSource) {
    return {
      ok: false,
      images: [],
      promptUsed,
      modelUsed: geminiModel,
      providerUsed: 'gemini',
      error: 'صورة المصدر غير صالحة لوضع التعديل (يُشترط PNG/JPEG/WebP بصيغة data URL).',
    };
  }

  if (req.mode === 'edit' && !geminiCred.apiKey) {
    return {
      ok: false,
      images: [],
      promptUsed,
      modelUsed: geminiModel,
      providerUsed: 'gemini',
      missingKey: true,
      requiresPaidKey: true,
      error:
        'تعديل صورة موجودة يتطلب GEMINI_API_KEY مفعّلاً على الخادم (نموذج FLUX.1 Schnell مخصّص لتوليد الصور الجديدة من النص).',
    };
  }

  if (!cfCfg.configured && !geminiCred.apiKey) {
    return {
      ok: false,
      images: [],
      promptUsed,
      modelUsed: defaultReportedModel,
      providerUsed: primaryProvider,
      missingKey: true,
      requiresPaidKey: true,
      error:
        'لا يوجد مزوّد توليد صور مفعّل على الخادم بعد. أضف CLOUDFLARE_ACCOUNT_ID وCLOUDFLARE_API_TOKEN (لـ FLUX.1 Schnell) أو GEMINI_API_KEY (يفضّل خطة مدفوعة) في متغيرات البيئة.',
    };
  }

  const startMs = Date.now();
  const tryCloudflare = () =>
    generateWithCloudflareFlux({
      env,
      promptUsed,
      count,
      aspectRatio,
      imageType,
      steps: req.steps,
      seed: req.seed,
    });
  const tryGemini = () =>
    generateWithGeminiImage({
      apiKey: geminiCred.apiKey!,
      env,
      model: geminiModel,
      req,
      promptUsed,
      aspectRatio,
      imageType,
      count,
      parsedSource,
    });

  let finalRes: AiImageGenerationResponse;
  if (primaryProvider === 'cloudflare') {
    if (cfCfg.configured) {
      finalRes = await tryCloudflare();
      if (!finalRes.ok && allowFallback && geminiCred.apiKey && req.mode !== 'edit') {
        const fbRes = await tryGemini();
        if (fbRes.ok) {
          finalRes = { ...fbRes, fallbackUsed: true };
        }
      }
    } else if (allowFallback && geminiCred.apiKey) {
      finalRes = { ...(await tryGemini()), fallbackUsed: true };
    } else {
      finalRes = {
        ok: false,
        images: [],
        promptUsed,
        modelUsed: CLOUDFLARE_DEFAULT_IMAGE_MODEL,
        providerUsed: 'cloudflare',
        missingKey: true,
        error: cfCfg.warningAr || 'متغيرات Cloudflare Workers AI غير مضبوطة على الخادم.',
      };
    }
  } else {
    if (geminiCred.apiKey) {
      finalRes = await tryGemini();
      if (!finalRes.ok && allowFallback && cfCfg.configured && req.mode !== 'edit') {
        const fbRes = await tryCloudflare();
        if (fbRes.ok) {
          finalRes = { ...fbRes, fallbackUsed: true };
        }
      }
    } else if (allowFallback && cfCfg.configured && req.mode !== 'edit') {
      finalRes = { ...(await tryCloudflare()), fallbackUsed: true };
    } else {
      finalRes = {
        ok: false,
        images: [],
        promptUsed,
        modelUsed: geminiModel,
        providerUsed: 'gemini',
        missingKey: true,
        requiresPaidKey: true,
        error: 'مفتاح Gemini لتوليد الصور غير مضاف على الخادم بعد.',
      };
    }
  }

  const imageLatencyMs = Date.now() - startMs;
  await recordAiOperation(
    env,
    {
      provider: finalRes.providerUsed || primaryProvider,
      model: finalRes.modelUsed,
      taskType: 'image_generate',
      surface: 'image_studio',
      ok: finalRes.ok,
      latencyMs: imageLatencyMs,
      requestCount: Math.max(1, count),
      fallbackUsed: Boolean(finalRes.fallbackUsed),
      error: finalRes.ok ? null : finalRes.error || null,
    },
    vaultAuth
  ).catch(() => {});

  await recordProviderOutcome(
    env,
    'image',
    {
      ok: finalRes.ok,
      at: new Date().toISOString(),
      provider: finalRes.providerUsed || primaryProvider,
      model: finalRes.modelUsed,
      latencyMs: imageLatencyMs,
      error: finalRes.ok ? null : finalRes.error || null,
      fallbackUsed: Boolean(finalRes.fallbackUsed),
    },
    vaultAuth
  ).catch(() => {});

  return finalRes;
}
