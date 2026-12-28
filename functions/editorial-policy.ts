import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/editorial-policy',
  heading: 'سياسة النشر',
  title: 'سياسة النشر | مجلة المساحة',
  description: 'المعايير التحريرية والضوابط المهنية المعتمدة للنشر في مجلة المساحة.',
  schemaType: 'WebPage',
});
