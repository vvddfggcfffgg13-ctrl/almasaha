import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/audio',
  heading: 'الأغاني والشعر الصوتي',
  title: 'الأغاني والشعر الصوتي | مجلة المساحة',
  description: 'استمع إلى الأغاني المرخّصة والقصائد الصوتية والشعر الفصيح والشعر الشعبي العراقي والإلقاء والأمسيات الشعرية في مجلة المساحة.',
  schemaType: 'CollectionPage',
  keywords: ['الأغاني والشعر الصوتي', 'قصائد صوتية', 'شعر مسموع', 'مجلة المساحة'],
});
