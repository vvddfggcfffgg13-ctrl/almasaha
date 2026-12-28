import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/contact',
  heading: 'اتصل بنا',
  title: 'اتصل بنا | مجلة المساحة',
  description: 'قنوات التواصل الرسمية مع إدارة وهيئة تحرير مجلة المساحة الثقافية.',
  schemaType: 'ContactPage',
});
