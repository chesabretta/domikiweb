// Вход: разбираем адрес и зовём нужную функцию.
import { ApiError, json, LANGS, lang, limit, readJson } from './lib.js';
import { LEGAL } from './defaults.js';
import { admin } from './admin.js';
import { checkByToken, createFromSite, makeQuote, onStripeEvent, releaseByToken, releaseExpired } from './bookings.js';
import { calendar, chooseLang, countEvent, joinWaitlist, langPage, legal, legalPage, photo, robots, sitemap, siteContent } from './site.js';
import { verifyWebhook } from './stripe.js';
import { runTasks } from './tasks.js';

async function route(req, env, ctx) {
  const url = new URL(req.url);
  const path = url.pathname;
  const is = (method, p) => req.method === method && path === p;

  if (path.startsWith('/api/admin/')) return admin(req, env, ctx, url);

  if (is('POST', '/api/stripe/webhook')) {
    const raw = await req.text();
    if (!(await verifyWebhook(env.STRIPE_WEBHOOK_SECRET, req.headers.get('stripe-signature'), raw))) throw new ApiError(400, 'bad_signature', 'Подпись не сошлась');
    await onStripeEvent(env, ctx, JSON.parse(raw)); // при ошибке ответим 500, и Stripe пришлёт событие ещё раз
    return json({ received: true });
  }

  if (is('GET', '/api/site')) return json(await siteContent(env, lang(url.searchParams.get('lang'))));
  if (is('GET', '/api/calendar')) {
    ctx.waitUntil(releaseExpired(env, 2).catch((e) => console.error('release', e.message)));
    return json(await calendar(env));
  }
  if (is('POST', '/api/quote')) return json((await makeQuote(env, await readJson(req))).out);
  if (is('POST', '/api/bookings')) {
    await limit(env, req, 'book', 10, 3600);
    return json(await createFromSite(env, ctx, await readJson(req)), 201);
  }
  const m = path.match(/^\/api\/bookings\/([0-9a-f]{48})(\/check|\/release)?$/);
  if (m && req.method === 'GET' && !m[2]) return json(await checkByToken(env, ctx, m[1]));
  if (m && req.method === 'POST' && m[2] === '/check') return json(await checkByToken(env, ctx, m[1]));
  if (m && req.method === 'POST' && m[2] === '/release') return json({ status: await releaseByToken(env, m[1]) });
  if (is('POST', '/api/waitlist')) return joinWaitlist(req, env, ctx);
  if (is('POST', '/api/event')) return countEvent(req, env);
  const doc = path.match(/^\/api\/legal\/([\w-]+)$/);
  if (doc && Object.hasOwn(LEGAL, doc[1])) return json(await legal(env, doc[1]));
  if (path.startsWith('/api/')) throw new ApiError(404, 'not_found', 'Нет такого адреса');

  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  if (path.startsWith('/photo/')) return photo(env, path.slice(7));
  if (path === '/' || path === '/index.html') return new Response(null, { status: 302, headers: { location: `/${chooseLang(req)}/`, vary: 'accept-language', 'cache-control': 'no-store' } });
  const l = path.match(/^\/(\w\w)(\/?)$/);
  if (l && LANGS.includes(l[1])) return l[2] ? langPage(req, env, l[1]) : Response.redirect(`${url.origin}/${l[1]}/`, 301);
  if (path === '/sitemap.xml') return sitemap(env, req);
  if (path === '/robots.txt') return robots(env, req);
  if (Object.hasOwn(LEGAL, path.slice(1))) return legalPage(env, path.slice(1));
  return new Response('Страница не найдена', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

export default {
  async fetch(req, env, ctx) {
    try {
      return await route(req, env, ctx);
    } catch (e) {
      if (e instanceof ApiError) return json({ error: { code: e.code, message: e.message, ...e.extra } }, e.status);
      console.error(e.stack || e);
      return json({ error: { code: 'server', message: 'Что-то сломалось, попробуйте ещё раз' } }, 500);
    }
  },
  scheduled(_event, env, ctx) {
    ctx.waitUntil(runTasks(env));
  },
};
