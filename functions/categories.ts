import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/categories',
  heading: 'الأقسام والتصنيفات',
  title: 'الأقسام والتصنيفات | مجلة المساحة',
  description: 'تصفّح جميع أقسام مجلة المساحة الثقافية في الفلسفة والأدب والشعر والنقد والتاريخ والفنون والحوارات والملفات الخاصة.',
  schemaType: 'CollectionPage',
});
