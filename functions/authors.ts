import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/authors',
  heading: 'الكتّاب والشعراء',
  title: 'الكتّاب والشعراء | مجلة المساحة',
  description: 'دليل الكتّاب والباحثين والشعراء المساهمين في مجلة المساحة الثقافية.',
  schemaType: 'CollectionPage',
});
