import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/videos',
  heading: 'المرئيات',
  title: 'المرئيات والفيديو | مجلة المساحة',
  description: 'أفلام قصيرة وتقارير بصرية ولقاءات مصوّرة من مجلة المساحة الثقافية.',
  schemaType: 'CollectionPage',
});
