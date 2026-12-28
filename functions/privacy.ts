import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/privacy',
  heading: 'سياسة الخصوصية',
  title: 'سياسة الخصوصية | مجلة المساحة',
  description: 'سياسة الخصوصية وحماية البيانات الشخصية في منصة مجلة المساحة.',
  schemaType: 'WebPage',
});
