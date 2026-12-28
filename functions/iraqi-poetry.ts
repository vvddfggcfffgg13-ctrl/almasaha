import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/iraqi-poetry',
  heading: 'الشعر الشعبي العراقي',
  title: 'الشعر الشعبي العراقي | مجلة المساحة',
  description: 'مساحة مخصصة للشعر الشعبي العراقي: القصائد الشعبية والأبوذية والدارمي والموال والذائقة العراقية الأصيلة.',
  schemaType: 'CollectionPage',
  keywords: ['الشعر الشعبي العراقي', 'أبوذية', 'دارمي', 'قصائد شعبية', 'مجلة المساحة'],
});
