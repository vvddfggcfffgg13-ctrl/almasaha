import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/terms',
  heading: 'شروط الاستخدام',
  title: 'شروط الاستخدام | مجلة المساحة',
  description: 'القواعد والشروط المنظمة لاستخدام منصة مجلة المساحة وحقوق الملكية الفكرية.',
  schemaType: 'WebPage',
});
