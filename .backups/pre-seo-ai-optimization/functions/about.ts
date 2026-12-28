import {
  DEFAULT_DESCRIPTION,
  resolveOrigin,
  rewriteHtmlResponse,
  type SeoEnv,
} from './_shared/seoMeta';

export async function onRequestGet(context: {
  env: SeoEnv;
  next: () => Promise<Response>;
}): Promise<Response> {
  const origin = resolveOrigin(context.env);
  const canonicalUrl = `${origin}/about`;

  return rewriteHtmlResponse(context.next, {
    title: 'من نحن | مجلة المساحة',
    description: DEFAULT_DESCRIPTION,
    canonicalUrl,
    type: 'website',
    isDefaultImage: true,
    imageUrl: `${origin}/og-image.png`,
    twitterImageUrl: `${origin}/twitter-card.png`,
    imageAlt: 'مجلة المساحة | ALMASAHA — من نحن',
  });
}
