import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/editorial-board',
  heading: 'هيئة التحرير',
  title: 'هيئة التحرير | مجلة المساحة',
  description: 'تعرّف على أعضاء هيئة التحرير المعتمدين في مجلة المساحة الثقافية.',
  schemaType: 'AboutPage',
});
