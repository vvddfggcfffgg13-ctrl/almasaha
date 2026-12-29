/**
 * ALMASAHA AI Image Generation & Editing Service (Founder-only via API handlers).
 *
 * Uses the modern `@google/genai` SDK via Interactions API (`ai.interactions.create`):
 *   - Default model: `gemini-3.1-flash-lite-image`
 *   - High-quality model: `gemini-nano-banana-3` (1K / 2K / 4K)
 *
 * STRICT CLEAN-IMAGE GUARANTEE:
 *   Every generated image is explicitly instructed to be a clean standalone photograph
 *   or artwork — NO text inside image, NO headlines, NO news cards, NO logos,
 *   NO frames, NO borders, NO watermarks, NO poster templates.
 *
 * HONESTY GUARANTEE:
 *   Never returns simulated, stock, or fake placeholder images when API key is missing
 *   or upstream generation fails.
 */

import { GoogleGenAI } from '@google/genai';
import { resolveCredentialChain, type VaultAuthContext } from '../ai/vault.ts';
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

const IMAGE_MODELS: AiImageConfigStatus['supportedModels'] = [
  {
    id: 'gemini-3.1-flash-lite-image',
    label: 'Gemini 3.1 Flash Lite Image (افتراضي)',
    description: 'سريع ومتوازن لتوليد وتحرير الصور التحريرية النظيفة بجودة عالية.',
    paidKeyRequired: true,
    supportsSizes: ['1K'],
  },
  {
    id: 'gemini-nano-banana-3',
    label: 'Gemini Nano Banana 3 (فائق الدقة)',
    description: 'جودة احترافية أعلى مع دعم دقة 1K و2K و4K ومشاهد فوتوغرافية معقّدة.',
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
    // Vault may be empty or unreachable; fall through to honest missing-key response
  }

  return { apiKey: null, source: 'none' };
}

export async function getAiImageConfigStatus(
  env: AiRuntimeEnv & { NEWS_GEMINI_API_KEY?: string },
  vaultAuth?: VaultAuthContext
): Promise<AiImageConfigStatus> {
  const cred = await resolveImageGenCredential(env, vaultAuth);
  return {
    configured: Boolean(cred.apiKey),
    source: cred.source,
    defaultModel: 'gemini-3.1-flash-lite-image',
    supportedModels: IMAGE_MODELS,
    envVarName: 'GEMINI_API_KEY',
    note: cred.apiKey
      ? 'مفتاح Gemini متصل على الخادم. ملاحظة: نماذج توليد الصور تتطلب مفتاحاً مفعّلاً بالفوترة (Paid Tier) في Google AI Studio.'
      : 'مفتاح Gemini غير مضاف حالياً على الخادم. أضف GEMINI_API_KEY في متغيرات البيئة/Secrets (يفضّل خطة مدفوعة) لتفعيل توليد الصور الحقيقي.',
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

  parts.push(CLEAN_IMAGE_SUFFIX);
  return parts.join('\n');
}

function sanitizeKeyError(msg: string, secret: string): string {
  let clean = msg || 'فشل توليد الصورة.';
  if (secret && secret.length > 6) {
    clean = clean.split(secret).join('[REDACTED]');
  }
  clean = clean.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
  return clean.slice(0, 420);
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const m = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) return null;
  const mimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  return { mimeType, base64: m[2] };
}

export async function generateOrEditAiImages(
  req: AiImageGenerationRequest,
  env: AiRuntimeEnv & { NEWS_GEMINI_API_KEY?: string },
  vaultAuth?: VaultAuthContext
): Promise<AiImageGenerationResponse> {
  const model: AiImageModelId =
    req.model === 'gemini-nano-banana-3' ? 'gemini-nano-banana-3' : 'gemini-3.1-flash-lite-image';
  const aspectRatio: AiImageAspectRatio =
    req.aspectRatio && SUPPORTED_ASPECTS.has(req.aspectRatio) ? req.aspectRatio : '16:9';
  const imageType: AiImageType = req.imageType || 'photorealistic';
  const count = Math.max(1, Math.min(4, Number(req.count || 1)));
  const promptUsed = buildCleanImagePrompt(req);

  if (!req.prompt?.trim() && !req.contentContext?.title?.trim()) {
    return {
      ok: false,
      images: [],
      promptUsed,
      modelUsed: model,
      error: 'يرجى إدخال وصف الصورة أو توفير عنوان/محتوى المادة لتوليد الصورة.',
    };
  }

  const cred = await resolveImageGenCredential(env, vaultAuth);
  if (!cred.apiKey) {
    return {
      ok: false,
      images: [],
      promptUsed,
      modelUsed: model,
      missingKey: true,
      requiresPaidKey: true,
      error:
        'مفتاح Gemini لتوليد الصور غير مضاف على الخادم بعد. أضف GEMINI_API_KEY (مفتاح مفعّل بالفوترة في Google AI Studio) عبر متغيرات البيئة/Secrets لتفعيل التوليد الفعلي.',
    };
  }

  const ai = new GoogleGenAI({
    apiKey: cred.apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const parsedSource = req.mode === 'edit' && req.sourceImageDataUrl ? parseDataUrl(req.sourceImageDataUrl) : null;
  if (req.mode === 'edit' && !parsedSource) {
    return {
      ok: false,
      images: [],
      promptUsed,
      modelUsed: model,
      error: 'صورة المصدر غير صالحة لوضع التعديل (يُشترط PNG/JPEG/WebP بصيغة data URL).',
    };
  }

  const responseFormat: Record<string, unknown> = {
    type: 'image',
    aspect_ratio: aspectRatio,
  };
  if (model === 'gemini-nano-banana-3' && req.imageSize && ['1K', '2K', '4K'].includes(req.imageSize)) {
    responseFormat.image_size = req.imageSize;
  }

  const generateSingle = async (idx: number): Promise<AiGeneratedImageResult> => {
    const inputPayload = parsedSource
      ? [
          { type: 'image' as const, data: parsedSource.base64, mime_type: parsedSource.mimeType },
          {
            type: 'text' as const,
            text: `Edit this image carefully according to this instruction while preserving other elements as much as possible: ${req.prompt.trim()}\n${CLEAN_IMAGE_SUFFIX}`,
          },
        ]
      : count > 1
      ? `${promptUsed}\nVariation #${idx + 1}: distinct photographic framing and subtle lighting nuance.`
      : promptUsed;

    const interaction = await ai.interactions.create({
      model,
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
      model,
      promptUsed,
      aspectRatio,
      imageType,
      createdAt: new Date().toISOString(),
      rightsCategory: 'ai_generated',
      disclosureLabel: 'صورة مولّدة بالذكاء الاصطناعي (ليست توثيقاً فوتوغرافياً لحدث واقعي)',
    };
  };

  try {
    const settled = await Promise.allSettled(
      Array.from({ length: count }, (_, idx) => generateSingle(idx))
    );
    const images: AiGeneratedImageResult[] = [];
    const errors: string[] = [];
    for (const s of settled) {
      if (s.status === 'fulfilled') images.push(s.value);
      else errors.push(sanitizeKeyError(s.reason instanceof Error ? s.reason.message : String(s.reason), cred.apiKey));
    }

    if (images.length === 0) {
      const combinedErr = errors[0] || 'تعذّر توليد الصورة.';
      const isQuotaOrBilling = /429|RESOURCE_EXHAUSTED|quota|billing|403|PERMISSION_DENIED/i.test(combinedErr);
      return {
        ok: false,
        images: [],
        promptUsed,
        modelUsed: model,
        requiresPaidKey: isQuotaOrBilling,
        error: isQuotaOrBilling
          ? `رفضت خدمة Gemini توليد الصورة (${combinedErr}). تأكد أن المفتاح مفعّل بالفوترة (Paid Tier) وله صلاحية الوصول إلى ${model}.`
          : combinedErr,
      };
    }

    return {
      ok: true,
      images,
      promptUsed,
      modelUsed: model,
      ...(errors.length > 0 ? { error: `تم توليد ${images.length} من ${count} صورة. فشل الباقي: ${errors[0]}` } : {}),
    };
  } catch (err) {
    return {
      ok: false,
      images: [],
      promptUsed,
      modelUsed: model,
      error: sanitizeKeyError(err instanceof Error ? err.message : String(err), cred.apiKey),
    };
  }
}
