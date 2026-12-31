// Кабинет хозяйки: всё под /api/admin/, только после входа.
import { ApiError, addDays, bad, diffDays, email, int, isDate, isTime, json, LANGS, lang, limit, nightsBetween, parisNow, randomToken, range, readJson, sameText, sha256, str, toMinutes } from './lib.js';
import { CHOICES, HOUSE_FIELDS, LEGAL, LIMITS, MAIL, SETTINGS, TEXT_FIELDS } from './defaults.js';
import { getHouses, getSeasons, getSettings, getTexts, houseName } from './content.js';
import { cancelBooking, confirmBooking, createByOwner, declineBooking, markPaid, must, refundHint } from './bookings.js';
import { finishConfirmed, syncInvoice } from './invoices.js';
import { guestMail, hasBothCodes, mailContext, put, sendQueue } from './mail.js';
import { isLive, stripeReady } from './stripe.js';
import { runTasks } from './tasks.js';
import { xlsx } from './xlsx.js';

/* ---------- вход ---------- */
const cookieName = 'domiki_sid';
const cookie = (req, value, age) => `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${new URL(req.url).protocol === 'https:' ? '; Secure' : ''}`;
const readCookie = (req) => (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(cookieName + '='))?.slice(cookieName.length + 1) || '';

export async function login(req, env) {
  await limit(env, req, 'login', 10, 900);
  const body = await readJson(req);
  const name = str(body.login, 'логин', { required: true, max: 60 }).toLowerCase();
  // Браузер присылает не пароль, а ключ из него (PBKDF2, 600 000 кругов). У нас лежит только отпечаток ключа.
  const key = str(body.key, 'пароль', { required: true, max: 64 });
  // Вход берётся из переменной OWNER (логин:отпечаток), а если её нет — из таблицы users.
  // На боевом сайте доступа к базе с компьютера нет, поэтому там переменная; на своём компьютере таблица.
  const [envLogin, envHash] = String(env.OWNER || '').split(':');
  const user = envLogin ? { login: envLogin.toLowerCase(), key_hash: envHash || '' }
    : await env.DB.prepare('SELECT * FROM users WHERE login = ?').bind(name).first();
  const known = user?.login === name && sameText(await sha256(key), user?.key_hash || '0'.repeat(64));
  if (!known) throw new ApiError(401, 'bad_login', 'Неверный логин или пароль');
  const sid = randomToken(32);
  const days = 30;
  await env.DB.prepare('INSERT INTO sessions(id_hash, login, expires_at) VALUES(?, ?, ?)').bind(await sha256(sid), name, Date.now() + days * 86_400_000).run();
  return json({ ok: true, login: name }, 200, { 'set-cookie': cookie(req, sid, days * 86_400) });
}
async function logout(req, env) {
  await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(await sha256(readCookie(req))).run();
  return json({ ok: true }, 200, { 'set-cookie': cookie(req, '', 0) });
}
async function guard(req, env) {
  const sid = readCookie(req);
  const s = sid && (await env.DB.prepare('SELECT login FROM sessions WHERE id_hash = ? AND expires_at > ?').bind(await sha256(sid), Date.now()).first());
  if (!s) throw new ApiError(401, 'login_required', 'Войдите в кабинет');
  return s.login;
}

/* ---------- как бронь выглядит в кабинете ---------- */
const view = (b) => ({
  id: b.id, status: b.status, source: b.source, house_id: b.house_id, from: b.date_from, to: b.date_to, nights: diffDays(b.date_from, b.date_to),
  name: b.name, phone: b.phone, email: b.email, address: b.address, lang: b.lang, adults: b.adults, children: b.children, comment: b.comment, owner_note: b.owner_note,
  lines: JSON.parse(b.lines), on_arrival: JSON.parse(b.on_arrival), total: b.total_cents, first: b.first_cents, second: b.second_cents, second_due: b.second_due,
  first_paid_at: b.first_paid_at, first_method: b.first_method, second_paid_at: b.second_paid_at, second_method: b.second_method, refunded: b.refunded || 0,
  created_at: b.created_at, confirmed_at: b.confirmed_at,
  invoice: b.stripe_invoice ? { number: b.invoice_number, url: b.invoice_url, pdf: b.invoice_pdf, status: b.invoice_status } : null,
  door_code: b.door_code, invoice_sent: Boolean(b.mail_sent), invoice_error: b.sync_error, link: `/api/bookings/${b.token}`,
});
const BOOKING_SQL = `SELECT b.*, (SELECT SUM(cents) FROM refunds r WHERE r.booking_id = b.id) AS refunded,
  EXISTS(SELECT 1 FROM emails e WHERE e.booking_id = b.id AND e.kind = 'confirmed' AND e.status = 'sent') AS mail_sent FROM bookings b`;
const one = async (env, id) => view(await env.DB.prepare(`${BOOKING_SQL} WHERE b.id = ?`).bind(id).first());

/* ---------- проверки для сохранения ---------- */
const TEXT_KEYS = new Set([
  ...Object.entries(TEXT_FIELDS).flatMap(([g, f]) => Object.keys(f).map((k) => `${g}.${k}`)),
  ...Object.keys(MAIL).flatMap((k) => [`mail.${k}.subject`, `mail.${k}.body`]),
  ...Object.keys(LEGAL).map((k) => `legal.${k}`),
]);
const okKey = (k) => TEXT_KEYS.has(k) || new RegExp(`^house\\.\\d{1,6}\\.(${Object.keys(HOUSE_FIELDS).join('|')})$`).test(k) || /^photo\.[0-9a-f]{32}$/.test(k);

function cleanSettings(section, input, current) {
  const def = SETTINGS[section];
  if (!def) throw bad('bad_section', 'Нет такого раздела настроек');
  const out = { ...current };
  for (const [k, v] of Object.entries(input)) {
    if (!(k in def)) throw bad('bad_field', `Нет такого поля: ${k}`);
    if (CHOICES[k]) { if (!CHOICES[k].includes(v)) throw bad('bad_choice', `Неверное значение: ${k}`); out[k] = v; }
    else if (typeof def[k] === 'number') out[k] = int(v, k, { min: LIMITS[k]?.[0] ?? 0, max: LIMITS[k]?.[1] ?? 1_000_000 });
    else if (k.endsWith('_time')) { if (!isTime(v)) throw bad('bad_time', 'Время нужно в виде 16:00'); out[k] = v; }
    else if (k === 'email' || k === 'owner_email') out[k] = email(v);
    else if (k.endsWith('_url') || k === 'instagram' || k === 'facebook') {
      out[k] = str(v, k, { max: 300 });
      if (out[k] && !/^https:\/\/\S+$/.test(out[k])) throw bad('bad_url', `Ссылка должна начинаться с https://: ${k}`);
    } else out[k] = str(v, k, { max: 500 });
  }
  if (section === 'terms' && out.second_due_days > out.full_days) throw bad('bad_terms', 'Срок второй половины должен быть меньше, чем порог полной оплаты');
  if (section === 'terms' && out.second_due_days > out.second_reminder_days) throw bad('bad_terms', 'Напоминание должно быть раньше срока оплаты');
  return out;
}

function season(b) {
  if (!isDate(b.from) || !isDate(b.to) || b.to < b.from) throw bad('bad_dates', 'Проверьте даты сезона');
  if (diffDays(b.from, b.to) > 730) throw bad('bad_dates', 'Сезон длиннее двух лет');
  return [int(b.house_id, 'домик', { min: 1 }), b.from, b.to, int(b.price, 'цена', { min: 1, max: 10_000_000 }), int(b.min_nights ?? 1, 'минимум ночей', { min: 1, max: 60 })];
}

const MAGIC = { 'image/jpeg': [0xff, 0xd8, 0xff], 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/webp': [0x52, 0x49, 0x46, 0x46] };

/* ---------- маршруты ---------- */
const R = [];
const on = (method, path, fn) => R.push({ method, re: new RegExp(`^/api/admin/${path.replace(/:id/g, '(\\d+)').replace(/:key/g, '([\\w.-]+)')}$`), fn });

on('GET', 'me', async ({ env, login }) => json({ login, stripe: stripeReady(env) ? (isLive(env) ? 'live' : 'test') : 'off', webhook: Boolean(env.STRIPE_WEBHOOK_SECRET), mail: env.RESEND_API_KEY ? (env.MAIL_TEST_TO ? 'test' : 'on') : 'off', dev: env.DEV === '1' }));
on('POST', 'logout', ({ req, env }) => logout(req, env));

on('GET', 'bookings', async ({ env, url }) => {
  const all = url.searchParams.get('all') === '1';
  const { results } = await env.DB.prepare(`${BOOKING_SQL} WHERE b.status NOT IN ('expired') ${all ? '' : "AND b.date_to >= ?1 AND b.status IN ('hold','request','confirmed')"} ORDER BY CASE b.status WHEN 'request' THEN 0 ELSE 1 END, b.date_from LIMIT 500`)
    .bind(...(all ? [] : [parisNow().today])).all();
  // Какие письма уже были и когда уйдут остальные
  const { terms } = await getSettings(env);
  const { results: sent } = await env.DB.prepare("SELECT booking_id, kind, status FROM emails WHERE booking_id = ANY(?::int[]) AND kind IN ('confirmed','remind_second','arrival','code','review')").bind(results.map((b) => b.id)).all();
  const state = new Map(sent.map((m) => [`${m.booking_id}|${m.kind}`, m.status]));
  const left = toMinutes(terms.checkin_time) - terms.code_hours * 60;
  const clock = (n) => { const m = ((n % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  return json({ bookings: results.map((b) => ({ ...view(b), letters: b.status !== 'confirmed' || !b.email ? [] : [
    { kind: 'confirmed', date: b.confirmed_on, time: '' },
    ...(b.second_cents && b.second_due < b.date_from && (!b.second_paid_at || state.has(`${b.id}|remind_second`)) ? [{ kind: 'remind_second', date: addDays(b.date_from, -terms.second_reminder_days), time: '08:00' }] : []),
    { kind: 'arrival', date: addDays(b.date_from, -terms.info_days), time: '08:00' },
    { kind: 'code', date: addDays(b.date_from, Math.floor(left / 1440)), time: clock(left) },
    { kind: 'review', date: addDays(b.date_to, 1), time: '08:00' },
  ].map((l) => ({ ...l, status: state.get(`${b.id}|${l.kind}`) || 'planned' })) })) });
});
on('POST', 'bookings', async ({ req, env }) => json({ booking: await one(env, (await createByOwner(env, await readJson(req))).id) }, 201));
on('GET', 'bookings/:id', async ({ env, args }) => {
  const b = await must(env, +args[0]);
  const { results } = await env.DB.prepare('SELECT id, kind, recipient, subject, status, error, created_at, sent_at FROM emails WHERE booking_id = ? ORDER BY id').bind(b.id).all();
  return json({ booking: await one(env, b.id), refund: b.status === 'cancelled' ? await refundHint(env, b) : null, emails: results });
});
on('PUT', 'bookings/:id', async ({ req, env, ctx, args }) => {
  const b = await must(env, +args[0]);
  const i = await readJson(req);
  await env.DB.prepare('UPDATE bookings SET name = ?, phone = ?, email = ?, address = ?, owner_note = ?, lang = ?, door_code = ? WHERE id = ?').bind(
    str(i.name ?? b.name, 'имя', { required: true, max: 120 }), str(i.phone ?? b.phone, 'телефон', { max: 40 }), email(i.email ?? b.email),
    str(i.address ?? b.address, 'адрес', { max: 250 }), str(i.owner_note ?? b.owner_note, 'заметка', { max: 1000 }), lang(i.lang ?? b.lang), str(i.door_code ?? b.door_code, 'код', { max: 60 }), b.id).run();
  // Код поменяли, когда гость уже получил старый: отправляем новый
  const now = await must(env, b.id);
  if (now.status === 'confirmed' && now.door_code && now.door_code !== b.door_code && now.date_to >= parisNow().today && (await env.DB.prepare('SELECT 1 FROM emails WHERE dedupe_key = ?').bind(`code:${b.id}`).first())) {
    await put(env, [guestMail(env, await mailContext(env), now, 'code', `code:${b.id}:${Date.now()}`)]);
    ctx.waitUntil(sendQueue(env));
  }
  return json({ booking: await one(env, b.id) });
});
on('POST', 'bookings/:id/confirm', async ({ env, ctx, args }) => { await confirmBooking(env, ctx, +args[0]); return json({ booking: await one(env, +args[0]) }); });
on('POST', 'bookings/:id/decline', async ({ env, ctx, args }) => { const r = await declineBooking(env, ctx, +args[0]); return json({ booking: await one(env, +args[0]), waitlist: r.waitlist }); });
on('POST', 'bookings/:id/cancel', async ({ env, ctx, args }) => { const r = await cancelBooking(env, ctx, +args[0]); return json({ booking: await one(env, +args[0]), waitlist: r.waitlist, refund: r.refund }); });
on('POST', 'bookings/:id/paid', async ({ req, env, args }) => { const i = await readJson(req); await markPaid(env, +args[0], i.part, i.method ?? 'transfer'); return json({ booking: await one(env, +args[0]) }); });
// Выписать счёт, если Stripe подключили позже или в прошлый раз была ошибка
on('POST', 'bookings/:id/invoice', async ({ env, ctx, args }) => {
  const b = await must(env, +args[0]);
  if (!stripeReady(env)) throw new ApiError(409, 'stripe_off', 'Stripe ещё не подключён');
  if (!['confirmed', 'cancelled'].includes(b.status)) throw new ApiError(409, 'wrong_status', 'Сначала подтвердите бронь');
  await env.DB.prepare('UPDATE bookings SET needs_sync = 1, sync_after = 0, sync_error = NULL WHERE id = ?').bind(b.id).run();
  if (b.status === 'confirmed') await finishConfirmed(env, b.id); else await syncInvoice(env, b.id);
  ctx.waitUntil(sendQueue(env));
  return json({ booking: await one(env, b.id) });
});
on('POST', 'bookings/:id/send', async ({ env, ctx, args }) => {
  const b = await must(env, +args[0]);
  if (b.status !== 'confirmed') throw new ApiError(409, 'wrong_status', 'Письмо со счётом уходит только по подтверждённой брони');
  if (!b.email) throw bad('no_email', 'У гостя нет почты: скачайте PDF и отправьте сами');
  await put(env, [guestMail(env, await mailContext(env), b, 'confirmed', `confirmed:${b.id}:${Date.now()}`)]);
  ctx.waitUntil(sendQueue(env));
  return json({ ok: true });
});

on('GET', 'calendar', async ({ env, url }) => {
  const from = url.searchParams.get('from') || parisNow().today, to = url.searchParams.get('to') || addDays(from, 400);
  if (!isDate(from) || !isDate(to)) throw bad('bad_dates', 'Проверьте даты');
  const { results } = await env.DB.prepare('SELECT n.house_id, n.night, n.booking_id, b.name, b.status FROM nights n LEFT JOIN bookings b ON b.id = n.booking_id WHERE n.night >= ? AND n.night < ? ORDER BY n.night').bind(from, to).all();
  return json({ nights: results });
});
on('PUT', 'calendar', async ({ req, env }) => {
  const i = await readJson(req);
  const house = int(i.house_id, 'домик', { min: 1 });
  const list = (v) => { const a = Array.isArray(v) ? [...new Set(v)] : []; if (a.length > 800 || !a.every(isDate)) throw bad('bad_dates', 'Проверьте даты'); return a; };
  const close = list(i.close), open = list(i.open);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM nights WHERE house_id = ? AND booking_id IS NULL AND night = ANY(?::text[])').bind(house, open),
    // OR IGNORE: ночь под бронью так и останется за бронью
    env.DB.prepare('INSERT INTO nights(house_id, night, booking_id) SELECT ?1, night, NULL FROM unnest(?2::text[]) AS night ON CONFLICT DO NOTHING').bind(house, close),
  ]);
  return json({ ok: true });
});

on('GET', 'waitlist', async ({ env }) => {
  const { results } = await env.DB.prepare("SELECT * FROM waitlist WHERE status <> 'done' AND date_to >= ? ORDER BY date_from, id LIMIT 300").bind(parisNow().today).all();
  const { results: busy } = await env.DB.prepare('SELECT house_id, night FROM nights WHERE night >= ?').bind(parisNow().today).all();
  const set = new Set(busy.map((n) => `${n.house_id}|${n.night}`));
  return json({ waitlist: results.map((w) => ({ ...w, free: nightsBetween(w.date_from, w.date_to).every((n) => !set.has(`${w.house_id}|${n}`)) })) });
});
on('PUT', 'waitlist/:id', async ({ req, env, args }) => {
  const { status } = await readJson(req);
  if (!['waiting', 'offered', 'done'].includes(status)) throw bad('bad_status', 'Неверный статус');
  await env.DB.prepare('UPDATE waitlist SET status = ? WHERE id = ?').bind(status, +args[0]).run();
  return json({ ok: true });
});

on('GET', 'content', async ({ env }) => {
  const [settings, texts, houses, seasons, photos, reviews] = await Promise.all([getSettings(env), getTexts(env), getHouses(env, false), getSeasons(env),
    env.DB.prepare('SELECT * FROM photos ORDER BY position, created_at').all(), env.DB.prepare('SELECT * FROM reviews ORDER BY position, id').all()]);
  return json({ settings, choices: CHOICES, texts, houses, seasons, photos: photos.results, reviews: reviews.results, fields: { text: TEXT_FIELDS, house: HOUSE_FIELDS, mail: Object.fromEntries(Object.entries(MAIL).map(([k, v]) => [k, v.title])) }, defaults: { mail: MAIL, legal: LEGAL } });
});
// { lang: 'de', texts: { 'terms.pay': '...' } }  меняется только этот язык; пустая строка возвращает текст по умолчанию
on('PUT', 'texts', async ({ req, env }) => {
  const i = await readJson(req);
  if (!LANGS.includes(i.lang)) throw bad('bad_lang', 'Неверный язык');
  const list = Object.entries(i.texts || {});
  if (!list.length || list.length > 100) throw bad('empty', 'Нечего сохранять');
  await env.DB.batch(list.map(([k, v]) => {
    if (!okKey(k)) throw bad('bad_key', `Неизвестный текст: ${k}`);
    const s = str(v, k, { max: 20_000 });
    if (k === 'mail.code.body' && s && !hasBothCodes(s)) throw bad('codes_missing', 'В письме с кодами должны остаться {{gate}} и {{box}}');
    return s ? env.DB.prepare('INSERT INTO texts(key, lang, value) VALUES(?, ?, ?) ON CONFLICT(key, lang) DO UPDATE SET value = excluded.value').bind(k, i.lang, s)
      : env.DB.prepare('DELETE FROM texts WHERE key = ? AND lang = ?').bind(k, i.lang);
  }));
  return json({ ok: true });
});
on('PUT', 'settings/:key', async ({ req, env, args }) => {
  const current = (await getSettings(env))[args[0]];
  const value = cleanSettings(args[0], await readJson(req), current);
  await env.DB.prepare('INSERT INTO settings(section, value) VALUES(?, ?) ON CONFLICT(section) DO UPDATE SET value = excluded.value').bind(args[0], JSON.stringify(value)).run();
  return json({ settings: value });
});

const houseValues = (i) => {
  const tags = Array.isArray(i.tags) ? i.tags.map((t) => str(t, 'метка', { max: 30, required: true })) : [];
  if (tags.length > 12) throw bad('too_many', 'Слишком много меток');
  return [int(i.position ?? 0, 'порядок'), i.active === false || i.active === 0 ? 0 : 1, int(i.beds, 'спальные места', { min: 1, max: 50 }), i.area_m2 ? int(i.area_m2, 'площадь', { min: 1, max: 1000 }) : null, JSON.stringify(tags), i.door_code === undefined ? null : str(i.door_code, 'код', { max: 60 })];
};
on('POST', 'houses', async ({ req, env }) => json(await env.DB.prepare('INSERT INTO houses(position, active, beds, area_m2, tags, door_code) VALUES(?, ?, ?, ?, ?, COALESCE(?, \'\')) RETURNING id').bind(...houseValues(await readJson(req))).first(), 201));
on('PUT', 'houses/:id', async ({ req, env, args }) => { await env.DB.prepare('UPDATE houses SET position = ?, active = ?, beds = ?, area_m2 = ?, tags = ?, door_code = COALESCE(?, door_code) WHERE id = ?').bind(...houseValues(await readJson(req)), +args[0]).run(); return json({ ok: true }); });

// Коды гостям: { gate, boxes: { id домика: код } }
on('PUT', 'codes', async ({ req, env }) => {
  const i = await readJson(req);
  const boxes = Object.entries(i.boxes || {}).slice(0, 50);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO settings(section, value) VALUES('codes', ?) ON CONFLICT(section) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ gate_code: str(i.gate, 'код шлагбаума', { max: 60 }) })),
    ...boxes.map(([id, code]) => env.DB.prepare('UPDATE houses SET door_code = ? WHERE id = ?').bind(str(code, 'код ключного бокса', { max: 60 }), int(id, 'домик', { min: 1 }))),
  ]);
  return json({ ok: true });
});

on('POST', 'seasons', async ({ req, env }) => json(await env.DB.prepare('INSERT INTO seasons(house_id, date_from, date_to, price_cents, min_nights) VALUES(?, ?, ?, ?, ?) RETURNING id').bind(...season(await readJson(req))).first(), 201));
on('PUT', 'seasons/:id', async ({ req, env, args }) => { await env.DB.prepare('UPDATE seasons SET house_id = ?, date_from = ?, date_to = ?, price_cents = ?, min_nights = ? WHERE id = ?').bind(...season(await readJson(req)), +args[0]).run(); return json({ ok: true }); });
on('DELETE', 'seasons/:id', async ({ env, args }) => { await env.DB.prepare('DELETE FROM seasons WHERE id = ?').bind(+args[0]).run(); return json({ ok: true }); });

on('POST', 'photos', async ({ req, env, url }) => {
  const kind = url.searchParams.get('kind');
  if (!['house', 'place', 'review'].includes(kind)) throw bad('bad_kind', 'Куда фото: house, place или review');
  const house = kind === 'house' ? int(url.searchParams.get('house_id'), 'домик', { min: 1 }) : null;
  const mime = (req.headers.get('content-type') || '').split(';')[0];
  if (Number(req.headers.get('content-length')) > 5_000_000) throw bad('too_large', 'Фото больше 5 МБ');
  const data = await req.arrayBuffer();
  const start = new Uint8Array(data.slice(0, 4));
  if (!MAGIC[mime]?.every((v, n) => start[n] === v)) throw bad('bad_image', 'Нужна картинка JPEG, PNG или WebP');
  if (data.byteLength > 5_000_000) throw bad('too_large', 'Фото больше 5 МБ');
  const id = randomToken(16);
  await env.PHOTOS.put(id, data);
  await env.DB.prepare('INSERT INTO photos(id, kind, house_id, position, mime, created_at) VALUES(?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM photos), ?, ?)').bind(id, kind, house, mime, Date.now()).run();
  return json({ id, url: `/photo/${id}` }, 201);
});
on('PUT', 'photos', async ({ req, env }) => { // порядок: { ids: [...] }
  const { ids } = await readJson(req);
  if (!Array.isArray(ids) || !ids.length || ids.length > 200) throw bad('bad_ids', 'Нужен список фото');
  await env.DB.batch(ids.map((id, n) => env.DB.prepare('UPDATE photos SET position = ? WHERE id = ?').bind(n, String(id))));
  return json({ ok: true });
});
on('DELETE', 'photos/:key', async ({ env, args }) => {
  await env.DB.batch([env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(args[0]), env.DB.prepare('DELETE FROM texts WHERE key = ?').bind(`photo.${args[0]}`)]);
  await env.PHOTOS.delete(args[0]);
  return json({ ok: true });
});
on('POST', 'reviews', async ({ req, env }) => { const i = await readJson(req); return json(await env.DB.prepare('INSERT INTO reviews(author, body, lang, position, created_at) VALUES(?, ?, ?, ?, ?) RETURNING id').bind(str(i.author, 'имя', { required: true, max: 100 }), str(i.body, 'отзыв', { required: true, max: 3000 }), lang(i.lang), int(i.position ?? 0, 'порядок'), Date.now()).first(), 201); });
on('DELETE', 'reviews/:id', async ({ env, args }) => { await env.DB.prepare('DELETE FROM reviews WHERE id = ?').bind(+args[0]).run(); return json({ ok: true }); });

const METHOD = { card: 'карта', transfer: 'перевод', cash: 'наличные' };
const on_ = (ms) => (ms ? { date: parisNow(ms).today } : null);
on('GET', 'export', async ({ env, url }) => {
  const from = url.searchParams.get('from'), to = url.searchParams.get('to');
  if (!isDate(from) || !isDate(to) || to < from) throw bad('bad_dates', 'Выберите период');
  const texts = await getTexts(env, 'house.');
  const { results } = await env.DB.prepare(`${BOOKING_SQL} WHERE b.date_from >= ? AND b.date_from <= ? AND (b.status = 'confirmed' OR (b.status = 'cancelled' AND (b.first_paid_at IS NOT NULL OR b.stripe_invoice IS NOT NULL))) ORDER BY b.date_from`).bind(from, to).all();
  const rows = results.map((b) => [
    b.name, on_(b.created_at), houseName(texts, b.house_id, 'ru'), { date: b.date_from }, { date: b.date_to }, diffDays(b.date_from, b.date_to), { money: b.total_cents },
    { money: b.first_cents }, on_(b.first_paid_at), METHOD[b.first_method] || '', { money: b.second_cents }, on_(b.second_paid_at), METHOD[b.second_method] || '',
    { money: (b.first_paid_at ? b.first_cents : 0) + (b.second_paid_at ? b.second_cents : 0) }, { money: b.refunded || 0 },
    b.status === 'cancelled' ? 'отменена' : b.first_paid_at && (b.second_paid_at || !b.second_cents) ? 'оплачено' : b.first_paid_at ? 'половина' : 'не оплачено', b.invoice_number || '',
  ]);
  const file = xlsx('Брони', ['Гость', 'Когда оформлено', 'Домик', 'Заезд', 'Выезд', 'Ночей', 'Сумма', 'Первая половина', 'Оплачена', 'Способ', 'Вторая половина', 'Оплачена', 'Способ', 'Получено', 'Возвращено картой', 'Состояние', 'Номер счёта'], rows,
    [26, 16, 18, 12, 12, 8, 12, 16, 12, 11, 16, 12, 11, 12, 18, 14, 18]);
  return new Response(file, { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="broni_${from}_${to}.xlsx"`, 'cache-control': 'no-store' } });
});

on('GET', 'stats', async ({ env, url }) => {
  const days = Math.min(366, Math.max(1, Number(url.searchParams.get('days')) || 30));
  const since = addDays(parisNow().today, -days);
  const [byEvent, bySource, byLang] = await env.DB.batch([
    env.DB.prepare('SELECT event, SUM(n) AS n FROM stats WHERE day > ? GROUP BY event').bind(since),
    env.DB.prepare("SELECT source, SUM(n) AS n FROM stats WHERE day > ? AND event = 'visit' GROUP BY source ORDER BY n DESC LIMIT 20").bind(since),
    env.DB.prepare("SELECT lang, SUM(n) AS n FROM stats WHERE day > ? AND event = 'visit' GROUP BY lang ORDER BY n DESC").bind(since),
  ]);
  return json({ days, events: byEvent.results, sources: bySource.results, langs: byLang.results });
});
on('GET', 'emails', async ({ env }) => json({ emails: (await env.DB.prepare('SELECT * FROM emails ORDER BY id DESC LIMIT 100').all()).results }));

// Только при разработке: прогнать расписание так, будто сегодня другой день. { today: '2027-03-10' }
on('POST', 'run-tasks', async ({ req, env }) => {
  if (env.DEV !== '1') throw new ApiError(404, 'not_found', 'Нет такой страницы');
  const { today, time = '09:00' } = await readJson(req);
  if (today && (!isDate(today) || !isTime(time))) throw bad('bad_dates', 'Проверьте дату и время');
  return json(await runTasks(env, today ? { today, minutes: toMinutes(time) } : undefined));
});

export async function admin(req, env, ctx, url) {
  // Второй слой защиты к SameSite: менять данные можно только со своего же сайта
  if (req.method !== 'GET' && req.headers.get('origin') !== url.origin) throw new ApiError(403, 'bad_origin', 'Запрос с чужого сайта');
  if (req.method === 'POST' && url.pathname === '/api/admin/login') return login(req, env);
  const who = await guard(req, env);
  for (const r of R) {
    if (r.method !== req.method) continue;
    const m = url.pathname.match(r.re);
    if (m) return r.fn({ req, env, ctx, url, args: m.slice(1), login: who });
  }
  throw new ApiError(404, 'not_found', 'Нет такого адреса');
}
