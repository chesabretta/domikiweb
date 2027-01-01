// Единственный вход сайта: страницы, api, фото, документы.
// Всё остальное из public (кабинет, /lib, 404) Netlify отдаёт сам, сюда это не попадает.
import { handle } from '../../src/index.js';
import { makeEnv, makeCtx } from '../../src/platform.js';

export default async (req: Request) => {
  const ctx = makeCtx();
  const res = await handle(req, makeEnv(), ctx);
  await ctx.done(); // письма и счета дописываются до того, как ответ уйдёт
  return res;
};

export const config = {
  path: [
    '/',                 // отсюда уводим на язык браузера
    // Языки перечислены поимённо: иначе функция перехватит и /kabinet/, и любой другой адрес,
    // который должен отдаваться из public как есть
    '/de', '/de/', '/ru', '/ru/', '/uk', '/uk/', '/fr', '/fr/',
    '/api/*',
    '/photo/*',
    '/sitemap.xml',
    '/robots.txt',
    '/cgv',
    '/mentions-legales',
    '/confidentialite',
    '/mediateur',
  ],
};
