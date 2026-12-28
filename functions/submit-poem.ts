import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/submit-poem',
  heading: 'تقديم قصيدة للمراجعة',
  title: 'تقديم قصيدة للمراجعة | مجلة المساحة',
  description: 'أرسل قصيدتك من الشعر الشعبي العراقي أو الشعر الفصيح لمراجعتها لدى هيئة تحرير مجلة المساحة قبل النشر.',
  schemaType: 'WebPage',
});
