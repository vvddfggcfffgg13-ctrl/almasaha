import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/podcasts',
  heading: 'البودكاست',
  title: 'البودكاست والحلقات الصوتية | مجلة المساحة',
  description: 'برامج صوتية وحوارات ثقافية وفكرية مفتوحة من إنتاج مجلة المساحة.',
  schemaType: 'CollectionPage',
});
