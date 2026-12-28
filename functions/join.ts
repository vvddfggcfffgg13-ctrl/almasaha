import { createStaticRouteHandler } from './_shared/staticRouteHandler';

export const onRequestGet = createStaticRouteHandler({
  path: '/join',
  heading: 'انضم إلى المساحة',
  title: 'انضم إلى الكتّاب وفريق المساحة | مجلة المساحة',
  description: 'شارك بمقالاتك وبحوثك وقصائدك أو انضم إلى فريق تحرير مجلة المساحة الثقافية.',
  schemaType: 'WebPage',
});
