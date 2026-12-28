import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/poetry',
  heading: 'الشعر الفصيح',
  title: 'الشعر الفصيح والقصائد | مجلة المساحة',
  description: 'ديوان الشعر العربي الفصيح في مجلة المساحة: قصائد عمودية وتفعيلة ونثرية مختارة بعناية تحريرية.',
  schemaType: 'CollectionPage',
  keywords: ['الشعر الفصيح', 'قصائد عربية', 'ديوان المساحة', 'مجلة المساحة'],
});
