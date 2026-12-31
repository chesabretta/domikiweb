// То, что видит гость: содержимое, календарь, языковые страницы, документы, поиск.
import { ApiError, bad, email, escapeHtml, int, json, LANGS, lang, limit, parisNow, range, readJson, siteUrl, str } from './lib.js';
import { LEGAL, TEXT_FIELDS } from './defaults.js';
import { getHouses, getSeasons, getSettings, getTexts, houseName, pick } from './content.js';
import { stripeReady, isLive } from './stripe.js';
import { day, mailContext, ownerMail, put, sendQueue, fill } from './mail.js';

/* ---------- всё содержимое страницы одним ответом ---------- */
const byAge = (r) => r.extra_adult > 0 || r.extra_child > 0 || (r.tax_mode !== 'none' && r.tax_adult > 0);

export async function siteContent(env, l) {
  const { today } = parisNow();
  const [settings, texts, houses, seasons, photos, reviews] = await Promise.all([getSettings(env), getTexts(env), getHouses(env), getSeasons(env),
    env.DB.prepare('SELECT id, kind, house_id FROM photos ORDER BY position, created_at').all(), env.DB.prepare('SELECT id, author, body, lang FROM reviews ORDER BY position, id').all()]);
  const shots = (kind, id = null) => photos.results.filter((p) => p.kind === kind && p.house_id === id).map((p) => ({ url: `/photo/${p.id}`, alt: pick(texts, `photo.${p.id}`, l) }));
  const plain = Object.fromEntries(Object.keys(texts).filter((k) => /^(site|terms|rules|camp|way|contact)\./.test(k)).map((k) => [k, pick(texts, k, l)]));
  Object.assign(plain, { 'terms.checkin': settings.terms.checkin_time, 'terms.checkout': settings.terms.checkout_time });
  const live = seasons.filter((s) => s.date_to >= today);
  return {
    lang: l, texts: plain,
    houses: houses.map((h) => {
      const own = live.filter((s) => s.house_id === h.id);
      return {
        id: h.id, beds: h.beds, area_m2: h.area_m2, tags: h.tags,
        ...Object.fromEntries(['name', 'short', 'description', 'sleeping', 'inside', 'outside'].map((k) => [k, pick(texts, `house.${h.id}.${k}`, l)])),
        photos: shots('house', h.id),
        price_from: own.length ? Math.min(...own.map((s) => s.price_cents)) : null,
        seasons: own.map((s) => ({ from: s.date_from, to: s.date_to, price: s.price_cents, min_nights: s.min_nights })),
      };
    }),
    photos: shots('place'), review_shots: shots('review'), reviews: reviews.results,
    contact: settings.contact,
    // Возраст ребёнка важен, только когда от него зависят деньги: по договору число гостей на сумму не влияет
    booking: { prepay_percent: settings.rates.prepay_percent, full_days: settings.terms.full_days,
      child_max_age: byAge(settings.rates) ? settings.rates.child_max_age : null, card: stripeReady(env), test_mode: stripeReady(env) && !isLive(env) },
    legal: Object.entries(LEGAL).map(([slug, [title]]) => ({ url: `/${slug}`, title })),
  };
}

// Занятые ночи без причин: почему занято, видно только в кабинете
export async function calendar(env) {
  const { today } = parisNow();
  const [nights, bounds] = await env.DB.batch([
    env.DB.prepare('SELECT house_id, night FROM nights WHERE night >= ? ORDER BY night').bind(today),
    env.DB.prepare('SELECT MIN(date_from) AS a, MAX(date_to) AS b FROM seasons WHERE date_to >= ?').bind(today),
  ]);
  const taken = {};
  for (const n of nights.results) (taken[n.house_id] ||= []).push(n.night);
  const { a, b } = bounds.results[0];
  return { today, opens: a && a > today ? a : today, ends: b, taken };
}

export async function joinWaitlist(req, env, ctx) {
  await limit(env, req, 'wait', 10, 3600);
  const i = await readJson(req);
  if (i.website) throw bad('spam', 'Не получилось отправить');
  range(i.from, i.to, { today: parisNow().today });
  const house = int(i.house_id, 'домик', { min: 1 });
  if (!(await getHouses(env)).some((h) => h.id === house)) throw new ApiError(404, 'no_house', 'Такого домика нет');
  const contact = str(i.contact, 'контакт', { required: true, max: 200 });
  if (contact.includes('@')) email(contact);
  const name = str(i.name, 'имя', { max: 120 });
  const row = await env.DB.prepare('INSERT INTO waitlist(house_id, date_from, date_to, name, contact, lang, created_at) VALUES(?, ?, ?, ?, ?, ?, ?) RETURNING id').bind(house, i.from, i.to, name, contact, lang(i.lang), Date.now()).first();
  const m = await mailContext(env);
  await put(env, [ownerMail(env, m, { key: `wait:${row.id}:${Date.now()}`, kind: 'owner_waitlist', subject: `Лист ожидания: ${houseName(m.texts, house, 'ru')}, ${day(i.from)}`, body: `${name ? name + ', ' : ''}${contact}\n${houseName(m.texts, house, 'ru')}: ${day(i.from)} - ${day(i.to)}` })]);
  ctx.waitUntil(sendQueue(env));
  return json({ ok: true }, 201);
}

const EVENTS = ['visit', 'whatsapp', 'call', 'book_open'];
export async function countEvent(req, env) {
  const i = await readJson(req, 2000);
  if (!EVENTS.includes(i.event)) throw bad('bad_event', 'Неизвестное событие');
  let source = 'напрямую';
  try { const h = new URL(i.referrer).hostname.replace(/^www\./, '').slice(0, 80); if (h && h !== new URL(req.url).hostname) source = h; } catch {}
  await env.DB.prepare('INSERT INTO stats(day, event, lang, source, n) VALUES(?, ?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1').bind(parisNow().today, i.event, lang(i.lang), i.event === 'visit' ? source : '').run();
  return json({ ok: true });
}

export async function photo(env, id) {
  if (!/^[0-9a-f]{32}$/.test(id)) return new Response('Нет такого фото', { status: 404 });
  const meta = await env.DB.prepare('SELECT mime FROM photos WHERE id = ?').bind(id).first();
  const body = meta && (await env.PHOTOS.get(id, 'stream'));
  if (!body) return new Response('Нет такого фото', { status: 404 });
  return new Response(body, { headers: { 'content-type': meta.mime, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
}

/* ---------- языковые адреса: /de/ /ru/ /uk/ /fr/ ---------- */
export function chooseLang(req) {
  const wanted = (req.headers.get('accept-language') || '').toLowerCase().split(',').map((x) => x.trim().slice(0, 2));
  return wanted.find((l) => LANGS.includes(l)) || 'de';
}

// Дизайн лежит одним файлом public/index.html. Здесь в него вставляется всё, что зависит от языка и нужно поиску.
export async function langPage(req, env, l) {
  const [page, settings, texts, photos] = await Promise.all([env.ASSETS.fetch(new URL('/', req.url)), getSettings(env), getTexts(env),
    env.DB.prepare("SELECT id FROM photos WHERE kind = 'place' ORDER BY position LIMIT 1").first()]);
  const base = siteUrl(env, req);
  const title = pick(texts, 'seo.title', l) || pick(texts, 'site.title', l) || 'Boofzheim';
  const description = pick(texts, 'seo.description', l) || pick(texts, 'site.phrase', l);
  const ld = {
    '@context': 'https://schema.org', '@type': 'LodgingBusiness', name: pick(texts, 'site.title', l) || title, description, url: `${base}/${l}/`,
    ...(settings.contact.phone ? { telephone: settings.contact.phone } : {}), ...(photos ? { image: `${base}/photo/${photos.id}` } : {}),
    address: { '@type': 'PostalAddress', streetAddress: settings.business.address || undefined, addressLocality: 'Boofzheim', addressRegion: 'Alsace', addressCountry: 'FR' },
  };
  const safe = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
  const head = [
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<link rel="canonical" href="${base}/${l}/">`,
    ...LANGS.map((x) => `<link rel="alternate" hreflang="${x}" href="${base}/${x}/">`), `<link rel="alternate" hreflang="x-default" href="${base}/de/">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`, `<meta property="og:description" content="${escapeHtml(description)}">`, `<meta property="og:url" content="${base}/${l}/">`,
    ...(photos ? [`<meta property="og:image" content="${base}/photo/${photos.id}">`] : []),
    `<script type="application/ld+json">${safe(ld)}</script>`,
  ].join('\n');
  const res = new HTMLRewriter()
    .on('html', { element: (e) => { e.setAttribute('lang', l); } })
    .on('title', { element: (e) => { e.setInnerContent(title); } })
    .on('head', { element: (e) => { e.append(head, { html: true }); } })
    .transform(page);
  const out = new Response(res.body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' } });
  return out;
}

export function sitemap(env, req) {
  const base = siteUrl(env, req);
  const alt = LANGS.map((x) => `<xhtml:link rel="alternate" hreflang="${x}" href="${base}/${x}/"/>`).join('');
  const urls = [...LANGS.map((l) => `<url><loc>${base}/${l}/</loc>${alt}</url>`), ...Object.keys(LEGAL).map((s) => `<url><loc>${base}/${s}</loc></url>`)].join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
}
// Тестовую копию в поиск не пускаем: индексация только с боевыми ключами
export const robots = (env, req) => new Response(isLive(env) ? `User-agent: *\nDisallow: /api/\nDisallow: /kabinet/\nSitemap: ${siteUrl(env, req)}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });

/* ---------- четыре документа ---------- */
export async function legal(env, slug) {
  const [settings, texts, seasons] = await Promise.all([getSettings(env), getTexts(env), getSeasons(env)]);
  const [title, body] = LEGAL[slug];
  const prices = seasons.map((s) => s.price_cents);
  const text = fill(texts[`legal.${slug}`]?.fr || body, {
    ...settings.business, phone: settings.contact.phone, email: settings.contact.email,
    price_from: prices.length ? `${(Math.min(...prices) / 100).toFixed(2).replace('.', ',')} €` : '[prix]',
    prepay: settings.rates.prepay_percent, second_due_days: settings.terms.second_due_days,
    // Условия отмены берутся только на французском: правка на другом языке попадёт сюда после перевода
    cancel: texts['terms.cancel']?.fr || '[À COMPLÉTER]', full_days: settings.terms.full_days, free_cancel_days: settings.terms.free_cancel_days || '',
    cleaning: settings.rates.cleaning_mode === 'extra' && settings.rates.cleaning ? `${(settings.rates.cleaning / 100).toFixed(2).replace('.', ',')} €` : '',
    rules: Object.keys(TEXT_FIELDS.rules).map((k) => texts[`rules.${k}`]?.fr).filter(Boolean).join(' ') || '[À COMPLÉTER]',
  });
  return { title, text };
}
export async function legalPage(env, slug) {
  const { title, text } = await legal(env, slug);
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head><body><main style="max-width:44rem;margin:2rem auto;padding:0 1rem;font:1.1rem/1.6 system-ui,sans-serif"><h1>${escapeHtml(title)}</h1><div style="white-space:pre-line">${escapeHtml(text)}</div></main></body></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff' } });
}
