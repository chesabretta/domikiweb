// npm test: поднимает сервер с отдельной базой и имитацией Stripe и проходит все сценарии.
import { createServer } from 'node:http';
import { pbkdf2Sync } from 'node:crypto';
import { fakeStripe } from './fake-stripe.mjs';
import { ownerSql } from '../scripts/owner.mjs';
import { quote as price } from '../src/price.js';
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { errorText, formats, LANGS, WORDS, words } from '../public/lib/words.js';
import { MAIL } from '../src/defaults.js';
import { NetlifyDev } from '@netlify/dev';

const PORT = 8790, SP = 8791, MP = 8792, BASE = `http://localhost:${PORT}`, SECRET = 'whsec_test';

// Прогон подменяет .env своими значениями. Исходный возвращаем при любом выходе:
// иначе тест стёр бы настоящие ключи, которые лежат в этом же файле
const envWas = existsSync('.env') ? readFileSync('.env', 'utf8') : null;
const envBack = () => { if (envWas === null) rmSync('.env', { force: true }); else writeFileSync('.env', envWas); };
for (const sig of ['exit', 'SIGINT', 'SIGTERM']) process.on(sig, () => { envBack(); if (sig !== 'exit') process.exit(1); });

// Ключи и адреса имитаций. Stripe можно выключить: проверяем, что сайт живёт заявками
// Функции видят переменные из .env, поэтому пишем их туда до запуска среды
function vars(stripeOn = true) {
  const lines = [
    'DEV=1', `STRIPE_WEBHOOK_SECRET=${SECRET}`, `STRIPE_API_BASE=http://127.0.0.1:${SP}`,
    'RESEND_API_KEY=re_x', `RESEND_API_BASE=http://127.0.0.1:${MP}`,
    ...(stripeOn ? ['STRIPE_SECRET_KEY=sk_test_x', 'STRIPE_PUBLISHABLE_KEY=pk_test_x'] : []),
  ];
  writeFileSync('.env', lines.join('\n') + '\n');
  for (const l of lines) { const [k, v] = l.split('='); process.env[k] = v; }
  if (!stripeOn) { delete process.env.STRIPE_SECRET_KEY; delete process.env.STRIPE_PUBLISHABLE_KEY; }
}

const mails = [];
const mailServer = createServer(async (req, res) => { let raw = ''; for await (const c of req) raw += c; mails.push(JSON.parse(raw)); res.end('{"id":"x"}'); });
const stripe = fakeStripe({ port: SP, webhook: `${BASE}/api/stripe/webhook`, secret: SECRET });
await stripe.listen(); await new Promise((r) => mailServer.listen(MP, '127.0.0.1', r));

vars();

// Своя копия сайта: база и хранилище фото из .netlify, данные из npm run dev не затрагиваются
let dev, server;
const db = async (sql) => (await dev.db.query(sql)).rows;
async function up() {
  dev = new NetlifyDev({ projectRoot: process.cwd(), logger: { log() {}, error() {}, warn() {}, debug() {} } });
  await dev.start();
  // Таблицы должны быть до первого запроса: иначе сервер не ответит и стенд решит, что он не поднялся
  await dev.db.applyMigrations('netlify/database/migrations');
  server = createServer(async (req, res) => {
    // Тело читаем целиком: иначе двоичные файлы (фото) портятся по дороге
    const chunks = [];
    if (req.method !== 'GET' && req.method !== 'HEAD') for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const out = await dev.handle(new Request(BASE + req.url, { method: req.method, headers: req.headers, body }));
    if (!out) { res.writeHead(404); return res.end('нет'); }
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(out.body ? Buffer.from(await out.arrayBuffer()) : null);
  });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`${BASE}/api/calendar`)).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  throw new Error('Сервер не поднялся');
}
const stop = async () => {
  const { closeDb } = await import('../src/db.js');
  await closeDb().catch(() => {});
  await new Promise((r) => server.close(r));
  await dev.stop();
};

// Чистая база на каждый прогон
await up();
await dev.db.reset();
await dev.db.applyMigrations('netlify/database/migrations');
await dev.db.exec(readFileSync('seed/demo.sql', 'utf8'));
// Старый набор ставок: в нём есть доплаты, залог и сбор, так проверяется весь калькулятор.
// Ставки по договору проверяются отдельно ниже
await dev.db.exec(`UPDATE seasons SET date_from = '2027-03-01' WHERE date_from = '2027-03-15';
  UPDATE settings SET value = (value::jsonb || '{"extra_adult":1000,"extra_child":500,"deposit":10000,"deposit_mode":"booking","tax_adult":100,"tax_mode":"owner"}'::jsonb)::text WHERE section = 'rates';`);
await dev.db.exec(ownerSql('owner', 'test-password-1'));

let cookie = '', ok = 0; const bad = [];
const t = (name, cond, info) => { if (cond) { ok++; console.log('  ок  ', name); } else { bad.push(name); console.log('  СБОЙ', name, info === undefined ? '' : JSON.stringify(info)); } };
async function api(method, path, body, headers = {}) {
  const r = await fetch(BASE + path, { method, headers: { origin: BASE, cookie, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body), redirect: 'manual' });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, headers: r.headers, body: type.includes('json') ? await r.json() : type.includes('sheet') ? Buffer.from(await r.arrayBuffer()) : await r.text() };
}
const A = (m, p, b) => api(m, `/api/admin/${p}`, b);
const wait = (ms = 500) => new Promise((r) => setTimeout(r, ms));
const guest = { name: 'Анна Müller <b>', phone: '+49 170 0000000', email: 'anna@example.com', address: 'Teststr. 1, Berlin', lang: 'de' };
const book = (house_id, from, to, more = {}) => api('POST', '/api/bookings', { ...guest, house_id, from, to, adults: 2, children: 0, ...more });
const row = async (id) => (await A('GET', `bookings/${id}`)).body;
const byToken = async (tok) => (await db(`SELECT * FROM bookings WHERE token = '${tok}'`))[0];
const got = (to, part) => mails.filter((m) => m.to[0] === to && m.subject.includes(part)).length;

try {
  console.log('\nРасчёт цены');
  {
    const house = { beds: 6 }, s = (id, a, b, p, m) => ({ id, date_from: a, date_to: b, price_cents: p, min_nights: m });
    const seasons = [s(1, '2027-05-01', '2027-05-31', 8000, 2), s(2, '2027-05-14', '2027-05-16', 11000, 3), s(3, '2027-06-01', '2027-06-30', 9000, 2)];
    const rates = { included_guests: 2, extra_adult: 1000, extra_child: 500, cleaning: 4000, cleaning_mode: 'extra', deposit: 10000, deposit_mode: 'booking', tax_adult: 100, tax_mode: 'owner', prepay_percent: 50 };
    const q = (from, to, adults, children, r = {}) => price({ house, seasons, rates: { ...rates, ...r }, from, to, adults, children });
    let x = q('2027-05-30', '2027-06-02', 3, 1);
    t('стык сезонов: 2 ночи по 80 и 1 по 90', x.lines[0].amount === 16000 && x.lines[1].amount === 9000);
    t('доплаты, уборка, залог, сбор, итого', x.total === 25000 + 3000 + 1500 + 4000 + 10000 + 900, x);
    t('половины дают ровно итог', x.first + x.second === x.total);
    x = q('2027-05-13', '2027-05-17', 2, 0);
    t('дорогие выходные перекрывают сезон', x.lines.find((l) => l.unit === 11000).qty === 3 && x.lines.find((l) => l.unit === 8000).qty === 1);
    t('минимум ночей по дню заезда', q('2027-05-14', '2027-05-16', 1, 0).problem === 'min_nights' && q('2027-05-14', '2027-05-17', 1, 0).ok);
    t('вне сезона нельзя', q('2027-06-29', '2027-07-02', 1, 0).problem === 'closed_season');
    x = q('2027-06-01', '2027-06-03', 2, 0, { deposit_mode: 'arrival', tax_mode: 'camping', cleaning_mode: 'included' });
    t('залог и сбор на месте не входят в итог', x.total === 18000 && x.on_arrival.length === 2 && x.included[0] === 'cleaning');
    t('слишком много гостей', q('2027-06-01', '2027-06-03', 5, 2).problem === 'too_many_guests');
    x = q('2027-06-01', '2027-06-04', 1, 0, { prepay_percent: 33, deposit_mode: 'none', cleaning_mode: 'included', tax_mode: 'none' });
    t('округление до цента', x.first === 8910 && x.first + x.second === 27000, x);
  }

  console.log('\nЯзыки');
  {
    // Буквы, которых в этом языке быть не должно: по ним видно забытый перевод
    const foreign = { de: /[а-яёіїєґ]/i, ru: /[іїєґ]/i, uk: /[ыэъё]/i, fr: /[а-яёіїєґ]/i };
    const rows = Object.entries(WORDS);
    const wrong = rows.filter(([, v]) => v.length !== 4 || v.some((x, i) => !x.trim() || foreign[LANGS[i]].test(x))).map(([k]) => k);
    t('каждое слово страницы есть на четырёх языках', rows.length > 100 && !wrong.length, wrong);
    const mismatch = rows.filter(([, v]) => new Set(v.map((x) => [...new Set(x.match(/\{\w+\}/g) || [])].sort().join())).size > 1).map(([k]) => k);
    t('подстановки в переводах совпадают', !mismatch.length, mismatch);
    const page = readFileSync('public/index.html', 'utf8');
    const body = page.slice(page.indexOf('<body>')).replace(/<!--[\s\S]*?-->|^\s*\/\/.*$|\s\/\/ .*$|\/\*[\s\S]*?\*\//gm, '');
    t('в самой странице ни одного слова мимо словаря', !/[а-яё]/i.test(body), body.match(/.{0,30}[а-яё]+.{0,30}/i)?.[0]);
    // Ключи, собранные на лету (w('tag_' + code)), сюда не попадают: после кавычки идёт +
    const used = [...page.matchAll(/data-(?:w|label)="(\w+)"|\bw\('([\w.]+)'\s*[,)]/g)].map((m) => m[1] || m[2]);
    t('страница не просит слов, которых нет', used.length > 60 && used.every((k) => WORDS[k]), used.filter((k) => !WORDS[k]));
    const codes = ['src/lib.js', 'src/site.js', 'src/price.js', 'src/bookings.js']
      .flatMap((x) => [...readFileSync(x, 'utf8').matchAll(/(?:ApiError\(\d+, |bad\(|problem: )'(\w+)'/g)].map((m) => m[1]))
      .filter((c) => !['wrong_status', 'bad_part', 'bad_method', 'bad_event', 'spam', 'too_large', 'bad_json', 'bad_signature', 'not_found'].includes(c));
    t('у каждой ошибки гостя есть перевод', codes.length > 8 && codes.every((c) => WORDS[`err_${c}`]) && errorText(words('de'), { code: 'нет такого' }) === WORDS.err_server[0], codes.filter((c) => !WORDS[`err_${c}`]));
    t('числа и деньги по правилам языка',
      [1, 2, 5, 21].map((n) => words('uk')('nights', { n })).join() === '1 ніч,2 ночі,5 ночей,21 ніч'
      && LANGS.every((l) => /^80\s€$/.test(formats(l).money(8000)))
      && formats('de').day('2027-04-20') === '20. April 2027', LANGS.map((l) => formats(l).money(8000)));
    t('письма гостю: четыре языка без чужих букв', Object.values(MAIL).every((m) => LANGS.every((l) => m[l]?.length === 2 && !foreign[l].test(m[l].join(' ')))));
    t('страница 404 на четырёх языках', LANGS.every((l) => readFileSync('public/404.html', 'utf8').includes(`lang="${l}"`)));
  }

  console.log('\nПубличная часть');
  let r = await api('GET', '/api/site?lang=fr');
  t('содержимое на французском, цена «от» из сезонов', r.body.houses[0].name === 'Chalet 1' && r.body.houses[0].price_from === 8000 && r.body.booking.test_mode === true);
  t('почта хозяйки и реквизиты наружу не видны', !JSON.stringify(r.body).includes('owner@example.com') && !JSON.stringify(r.body).includes('FR00'));
  r = await api('GET', '/', null, { 'accept-language': 'uk-UA,uk;q=0.9' }); t('корень ведёт на язык браузера', r.status === 302 && r.headers.get('location') === '/uk/');
  r = await api('GET', '/de/'); t('страница языка: lang, заголовок, hreflang, разметка', r.status === 200 && r.body.includes('<html lang="de">') && r.body.includes('Ferienhaus in Boofzheim') && r.body.includes('hreflang="uk"') && r.body.includes('LodgingBusiness'));
  r = await api('GET', '/kabinet/'); t('кабинет отдаётся, а не перехватывается', r.status === 200 && String(r.body).includes('kabinet.js'), r.status);
  r = await api('GET', '/lib/words.js'); t('словарь отдаётся дизайну', r.status === 200 && String(r.body).includes('export const WORDS'), r.status);
  r = await api('GET', '/sitemap.xml'); t('карта сайта с четырьмя языками', ['de', 'ru', 'uk', 'fr'].every((l) => r.body.includes(`/${l}/</loc>`)));
  r = await api('GET', '/robots.txt'); t('с тестовыми ключами поиск закрыт', r.body.includes('Disallow: /\n'));
  r = await api('GET', '/cgv'); t('CGV: цена и предоплата подставились', r.body.includes('65,00 €') && r.body.includes('50 %'));
  r = await api('POST', '/api/quote', { house_id: 1, from: '2027-03-10', to: '2027-03-14', adults: 2, children: 0 });
  t('расчёт: 4 ночи, 468 €', r.body.total === 46800 && r.body.first === 23400 && r.body.free, r.body);
  t('плохие даты отклонены', (await api('POST', '/api/quote', { house_id: 1, from: '2027-02-30', to: '2027-03-02' })).status === 400 && (await api('POST', '/api/quote', { house_id: 1, from: '2020-01-01', to: '2020-01-03' })).body.error.code === 'past_dates');

  console.log('\nВход в кабинет');
  t('без входа нельзя', (await A('GET', 'bookings')).status === 401);
  const key = (p) => pbkdf2Sync(p, 'domiki:owner', 600_000, 32, 'sha256').toString('hex');
  t('неверный пароль', (await A('POST', 'login', { login: 'owner', key: key('nope') })).status === 401);
  r = await A('POST', 'login', { login: 'Owner', key: key('test-password-1') });
  const set = r.headers.get('set-cookie') || ''; cookie = set.split(';')[0];
  t('вход, кука закрыта от скриптов', r.status === 200 && /HttpOnly/.test(set) && /SameSite=Strict/.test(set));
  t('запрос с чужого сайта отклонён', (await api('POST', '/api/admin/logout', {}, { origin: 'https://evil.example' })).status === 403);

  console.log('\nПуть 1: сайт и карта');
  r = await book(1, '2027-03-10', '2027-03-14', { expected_total: 46800 });
  t('форма карты на 234 €', r.body.mode === 'card' && r.body.client_secret && r.body.first === 23400, r.body);
  const one = await byToken(r.body.token);
  t('даты сразу закрыты для других', (await book(1, '2027-03-13', '2027-03-15')).body.error?.code === 'busy');
  t('заезд в день чужого выезда можно', (await api('POST', '/api/quote', { house_id: 1, from: '2027-03-14', to: '2027-03-16' })).body.free === true);
  r = await api('POST', '/api/quote', { house_id: 1, from: '2027-03-12', to: '2027-03-15' });
  t('форма предлагает другие домики', !r.body.free && r.body.alternatives.map((a) => a.house_id).join() === '2,3', r.body.alternatives);
  t('подделанный вебхук отклонён', (await api('POST', '/api/stripe/webhook', { type: 'payment_intent.succeeded', data: { object: { id: one.stripe_intent } } }, { 'stripe-signature': 't=1,v1=00' })).status === 400 && (await byToken(one.token)).status === 'hold');
  t('вебхук об оплате принят', (await stripe.pay(one.stripe_intent)) === 200); await wait(1500);
  let b = await row(one.id);
  t('бронь подтвердилась сама, половина отмечена', b.booking.status === 'confirmed' && b.booking.first_method === 'card', b);
  let inv = stripe.get((await byToken(one.token)).stripe_invoice);
  t('один счёт на всю сумму, оплачена половина', inv?.total === 46800 && inv.amount_paid === 23400 && inv.status === 'open' && inv.number === 'TEST-0001', inv);
  t('расчёт по ночам в счёте', inv.lines[0].description.includes('4 × 80,00 €') && inv.lines.length === 4, inv.lines);
  t('письма: гостю и хозяйке по одному', got(guest.email, 'bestätigt') === 1 && got('owner@example.com', 'оплачена') === 1, mails.map((m) => m.subject));
  t('в письме экранировано имя', mails.find((m) => m.to[0] === guest.email).html.includes('&lt;b&gt;'));
  await stripe.send('payment_intent.succeeded', { id: one.stripe_intent }); await api('POST', `/api/bookings/${one.token}/check`); await wait(800);
  t('повтор вебхука ничего не удвоил', got(guest.email, 'bestätigt') === 1 && stripe.calls.filter((c) => c.path === 'invoices').length === 1);
  t('гость доплатил картой в счёте', (await stripe.payInvoice(inv.id)) === 200 && (await row(one.id)).booking.second_method === 'card');

  console.log('\nБез вебхука и гонки');
  r = await book(1, '2027-04-01', '2027-04-04'); let x = await byToken(r.body.token);
  await stripe.pay(x.stripe_intent, { hook: false });
  t('страница гостя сама узнаёт об оплате', (await api('POST', `/api/bookings/${x.token}/check`)).body.status === 'confirmed');
  // Бронь на эти даты нужна дальше, в проверке календаря кабинета
  await book(3, '2027-07-05', '2027-07-09');
  // Двойную бронь не пускает уникальный ключ в базе. Проверяем это прямо в базе:
  // местная среда Netlify держит одну сессию Postgres на все соединения и две функции сразу,
  // поэтому настоящую одновременность через неё не показать. На боевом Postgres соединения независимы.
  const nights = ['2027-08-05', '2027-08-06', '2027-08-07', '2027-08-08'];
  const take = () => dev.db
    .query('INSERT INTO nights(house_id, night, booking_id) SELECT 3, night, NULL FROM unnest($1::text[]) AS night', [nights])
    .then(() => 'прошла', () => 'занято');
  const race = await Promise.all(Array.from({ length: 8 }, take));
  t('восемь одновременных попыток занять ночи: прошла одна', race.filter((x) => x === 'прошла').length === 1 && race.filter((x) => x === 'занято').length === 7, race);
  await dev.db.query("DELETE FROM nights WHERE house_id = 3 AND night = ANY($1::text[])", [nights]);
  t('цена поменялась: не списываем молча', (await book(2, '2027-04-10', '2027-04-13', { expected_total: 1 })).body.error.code === 'price_changed');
  r = await book(2, '2027-04-10', '2027-04-13'); x = await byToken(r.body.token);
  r = await book(2, '2027-04-11', '2027-04-14', { replaces: x.token });
  t('гость сменил даты: старая попытка отпущена', r.status === 201 && (await byToken(x.token)).status === 'expired' && stripe.get(x.stripe_intent).status === 'canceled', r.body);
  x = await byToken(r.body.token);
  await db(`UPDATE bookings SET hold_until = 1 WHERE id = ${x.id}`); await stop(); await up();
  await A('POST', 'run-tasks', {});
  t('брошенная оплата: даты открылись, платёж отменён', (await byToken(x.token)).status === 'expired' && stripe.get(x.stripe_intent).status === 'canceled' && (await db(`SELECT COUNT(*) n FROM nights WHERE booking_id = ${x.id}`))[0].n === 0);
  r = await book(2, '2027-04-20', '2027-04-23'); x = await byToken(r.body.token);
  await db(`UPDATE bookings SET hold_until = 1 WHERE id = ${x.id}`); await stripe.pay(x.stripe_intent, { hook: false });
  await A('POST', 'run-tasks', {});
  t('оплатил в последнюю секунду: бронь, а не потеря денег', (await byToken(x.token)).status === 'confirmed');
  // деньги по брони, чьи даты уже у другого
  r = await book(2, '2027-05-01', '2027-05-04'); x = await byToken(r.body.token);
  await db(`UPDATE bookings SET status = 'expired' WHERE id = ${x.id}`); await db(`DELETE FROM nights WHERE booking_id = ${x.id}`);
  await A('PUT', 'calendar', { house_id: 2, close: ['2027-05-02'], open: [] });
  await stripe.pay(x.stripe_intent); await wait(800);
  t('даты уже заняты: деньги вернулись сами', stripe.get(x.stripe_intent).refunded === x.first_cents && got(guest.email, 'erstattet') === 1);

  console.log('\nПуть 2: звонок и перевод');
  t('вручную на занятые даты нельзя', (await A('POST', 'bookings', { house_id: 1, from: '2027-03-11', to: '2027-03-12', name: 'X', total: 100 })).status === 409);
  r = await A('POST', 'bookings', { house_id: 2, from: '2027-06-10', to: '2027-06-14', name: 'Пётр', phone: '1', email: 'petr@example.com', address: 'A', lang: 'ru', adults: 2, total: 40001 });
  const two = r.body.booking.id;
  t('бронь заведена и держит даты', r.status === 201 && r.body.booking.status === 'request' && r.body.booking.first + r.body.booking.second === 40001, r.body);
  r = await A('POST', `bookings/${two}/confirm`); await wait();
  inv = stripe.get((await db(`SELECT stripe_invoice s FROM bookings WHERE id = ${two}`))[0].s);
  t('нажатие 1: счёт выписан и ушёл', r.body.booking.invoice?.number && inv.total === 40001 && got('petr@example.com', 'подтверждена') === 1, r.body);
  t('в письме реквизиты и ссылка на счёт', mails.findLast((m) => m.to[0] === 'petr@example.com').text.includes('FR00') && mails.findLast((m) => m.to[0] === 'petr@example.com').text.includes('invoice.stripe.com'));
  r = await A('POST', `bookings/${two}/paid`, { part: 'first' });
  t('нажатие 2: перевод отмечен и виден в счёте', r.body.booking.first_method === 'transfer' && inv.amount_paid === r.body.booking.first, inv);
  t('дважды одну половину не отметить', (await A('POST', `bookings/${two}/paid`, { part: 'first' })).status === 409);
  await A('POST', `bookings/${two}/paid`, { part: 'second' });
  t('обе половины: счёт оплачен', inv.status === 'paid' && (await row(two)).booking.second_method === 'transfer');
  r = await A('POST', 'bookings', { house_id: 3, from: '2027-06-10', to: '2027-06-12', name: 'Без почты', total: 30000 });
  const noMail = mails.length; r = await A('POST', `bookings/${r.body.booking.id}/confirm`); await wait();
  t('гость без почты: PDF есть, писем нет', Boolean(r.body.booking.invoice?.pdf) && mails.length === noMail, r.body.booking);

  console.log('\nStripe недоступен');
  stripe.down(true);
  r = await book(3, '2027-08-01', '2027-08-05'); await wait();
  t('сайт принял заявку без оплаты', r.body.mode === 'request' && got(guest.email, 'Anfrage') === 1 && got('owner@example.com', 'Новая заявка') === 1, r.body);
  const req = await byToken(r.body.token);
  t('даты заявки заняты', (await book(3, '2027-08-02', '2027-08-06')).body.error?.code === 'busy');
  r = await A('POST', `bookings/${req.id}/confirm`);
  t('подтвердить можно, счёт встал в очередь', r.body.booking.status === 'confirmed' && r.body.booking.invoice_error);
  stripe.down(false); await db(`UPDATE bookings SET sync_after = 0 WHERE id = ${req.id}`); await A('POST', 'run-tasks', {});
  t('Stripe ожил: счёт выписался, письмо ушло', Boolean((await row(req.id)).booking.invoice?.number) && got(guest.email, 'bestätigt') >= 2);

  console.log('\nОтмена, возврат, лист ожидания');
  t('запись в лист ожидания', (await api('POST', '/api/waitlist', { house_id: 3, from: '2027-08-02', to: '2027-08-04', contact: 'wait@example.com', lang: 'fr' })).status === 201);
  r = await A('POST', `bookings/${req.id}/cancel`); inv = stripe.get((await db(`SELECT stripe_invoice s FROM bookings WHERE id = ${req.id}`))[0].s);
  t('неоплаченная: счёт аннулирован, даты открыты', inv.status === 'void' && (await api('POST', '/api/quote', { house_id: 3, from: '2027-08-01', to: '2027-08-05' })).body.free);
  t('подсказка, кому предложить даты', r.body.waitlist[0]?.contact === 'wait@example.com' && r.body.waitlist[0].free, r.body.waitlist);
  x = (await db("SELECT * FROM bookings WHERE date_from = '2027-04-01'"))[0]; r = await A('POST', `bookings/${x.id}/cancel`); inv = stripe.get(x.stripe_invoice);
  t('оплаченная картой: остаток закрыт корректировкой, есть ссылка на возврат', inv.credited === x.second_cents && r.body.refund.card === x.first_cents && r.body.refund.stripe_url.includes('/test/'), r.body.refund);
  t('возврат картой: комиссия Stripe вычтена', r.body.refund.fee === Math.round(x.first_cents * 0.015) + 25 && r.body.refund.card_refund === x.first_cents - r.body.refund.fee, r.body.refund);
  t('отменённая не стала «оплаченной»', !(await row(x.id)).booking.second_paid_at);
  await stripe.refund(x.stripe_intent, x.first_cents); t('возврат из Stripe отметился', (await row(x.id)).booking.refunded === x.first_cents);
  t('отменить дважды нельзя', (await A('POST', `bookings/${x.id}/cancel`)).status === 409);
  r = await A('POST', 'bookings', { house_id: 1, from: '2027-09-01', to: '2027-09-03', name: 'Y', email: 'y@example.com', lang: 'fr', total: 100 }); await A('POST', `bookings/${r.body.booking.id}/decline`); await wait();
  t('отклонённая заявка: даты свободны, письмо ушло', got('y@example.com', 'demande') === 1 && !(await db(`SELECT 1 FROM nights WHERE booking_id = ${r.body.booking.id}`)).length);

  console.log('\nНапоминания');
  r = await A('POST', 'bookings', { house_id: 1, from: '2027-06-20', to: '2027-06-24', name: 'Ива', email: 'iva@example.com', lang: 'uk', total: 50000 }); const iva = r.body.booking.id;
  await A('POST', `bookings/${iva}/confirm`);
  const on = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10), plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const tick = async (d, time) => { for (let i = 0; i < 4; i++) await A('POST', 'run-tasks', { today: d, time }); };
  await tick(plus(on, 2)); t('второй день: тихо', got('owner@example.com', 'Проверьте банк: Ива') === 0);
  await tick(plus(on, 3)); t('третий день: сначала хозяйке', got('owner@example.com', 'Проверьте банк: Ива') === 1 && got('iva@example.com', 'Нагадування') === 0);
  await tick(plus(on, 5)); t('пятый день: гостю', got('iva@example.com', 'Нагадування') === 1);
  await A('POST', `bookings/${iva}/paid`, { part: 'first' });
  await tick('2027-06-05'); t('за 15 дней: рано', got('iva@example.com', 'друга половина') === 0);
  await tick('2027-06-06'); t('за 14 дней: вторая половина, срок за неделю', got('iva@example.com', 'друга половина') === 1 && mails.findLast((m) => m.subject.includes('друга половина')).text.includes('13 червня'));
  await tick('2027-06-14'); t('срок прошёл: хозяйке', got('owner@example.com', 'Нет второй половины: Ива') === 1);
  await tick('2027-06-18'); t('за два дня: как доехать', got('iva@example.com', 'зустрічі') === 1);
  t('хозяйке: код не указан', got('owner@example.com', 'Нет кода шлагбаума и ключного бокса: Ива') === 1, mails.filter((m) => m.subject.includes('кода')).map((m) => m.subject));
  await A('PUT', 'codes', { gate: '', boxes: { 1: '4711#' } }); await tick('2027-06-20', '15:00'); t('без кода шлагбаума письмо не уходит', got('iva@example.com', 'коди для входу') === 0);
  await A('PUT', 'codes', { gate: 'G77', boxes: { 1: '4711#' } }); await A('PUT', 'houses/1', { position: 1, beds: 4, area_m2: 35, tags: ['dog', 'bbq'] });
  { const s = JSON.stringify((await api('GET', '/api/site?lang=de')).body); t('коды на сайте не видны', !s.includes('4711') && !s.includes('G77')); }
  r = (await A('GET', 'bookings')).body.bookings.find((q) => q.id === iva).letters; t('в кабинете видно, когда что уйдёт', r.find((l) => l.kind === 'code').date === '2027-06-20' && r.find((l) => l.kind === 'code').time === '12:00' && r.find((l) => l.kind === 'arrival').date === '2027-06-18', r);
  t('текст без кодов не сохранить', (await A('PUT', 'texts', { lang: 'uk', texts: { 'mail.code.body': 'Код: {{code}}' } })).body.error?.code === 'codes_missing');
  await dev.db.exec("INSERT INTO texts(key, lang, value) VALUES('mail.code.body', 'uk', 'Старый текст: {{code}}')"); // остался от прошлой версии: должен уйти стандартный
  await tick('2027-06-20', '11:55'); t('за 4 часа 5 минут: рано', got('iva@example.com', 'коди для входу') === 0);
  await tick('2027-06-20', '12:00'); t('ровно за 4 часа: письмо с двумя кодами', got('iva@example.com', 'коди для входу') === 1 && mails.findLast((m) => m.to[0] === 'iva@example.com').text.includes('G77') && mails.findLast((m) => m.to[0] === 'iva@example.com').text.includes('4711#') && mails.findLast((m) => m.to[0] === 'iva@example.com').text.includes('16:00'));
  t('в остальных письмах кода нет', mails.filter((m) => m.text.includes('4711#')).length === 1);
  await A('PUT', `bookings/${iva}`, { door_code: '9900' }); await wait(); t('код поменяли: гость получил новый', got('iva@example.com', 'коди для входу') === 2 && mails.findLast((m) => m.to[0] === 'iva@example.com').text.includes('9900'));
  await A('PUT', 'settings/terms', { checkin_time: '10:00', code_hours: 12 }); r = (await A('GET', 'bookings')).body.bookings.find((q) => q.id === iva).letters.find((l) => l.kind === 'code'); t('12 часов до 10:00: вечером накануне', r.date === '2027-06-19' && r.time === '22:00', r);
  t('кривое время отклонено', (await A('PUT', 'settings/terms', { checkin_time: '25:00' })).status === 400);
  await A('PUT', 'settings/terms', { checkin_time: '16:00', code_hours: 4 });
  await tick('2027-06-25'); t('после выезда: просьба об отзыве', got('iva@example.com', 'відпочилося') === 1);
  await tick('2027-06-26'); t('ни одно письмо не повторилось', got('iva@example.com', '') === 7 && got('owner@example.com', 'Неделя с') === new Set(mails.filter((m) => m.subject.startsWith('Неделя с')).map((m) => m.subject)).size, mails.filter((m) => m.to[0] === 'iva@example.com').map((m) => m.subject));

  t('в письме за два дня есть строка о кодах', mails.find((m) => m.to[0] === 'iva@example.com' && m.subject.includes('зустрічі')).text.includes('Коди для в’їзду'));

  console.log('\nПо договору от 21.12.2026');
  await A('PUT', 'settings/rates', { extra_adult: 0, extra_child: 0, deposit: 0, deposit_mode: 'none', tax_adult: 0, tax_mode: 'none', cleaning: 4000 });
  const near = plus(on, 0); await A('POST', 'seasons', { house_id: 2, from: near, to: plus(on, 40), price: 6500, min_nights: 1 });
  r = await api('POST', '/api/quote', { house_id: 1, from: '2027-10-10', to: '2027-10-14', adults: 3, children: 1 });
  t('ночи и уборка 40 €, число гостей на сумму не влияет', r.body.total === 36000 && r.body.lines.map((l) => l.code).join() === 'night,cleaning' && r.body.first === 18000 && !r.body.full_payment, r.body);
  r = await api('POST', '/api/quote', { house_id: 2, from: plus(on, 13), to: plus(on, 15), adults: 2 }); t('13 дней до заезда: вся сумма сразу', r.body.first === 17000 && r.body.second === 0 && r.body.full_payment && r.body.second_due === null, r.body);
  r = await api('POST', '/api/quote', { house_id: 2, from: plus(on, 14), to: plus(on, 16), adults: 2 }); t('14 дней: ещё половинами, срок за неделю', r.body.first === 8500 && r.body.second_due === plus(on, 7), r.body);
  r = await book(2, plus(on, 5), plus(on, 7), { email: 'late@example.com', lang: 'ru' }); x = await byToken(r.body.token); await stripe.pay(x.stripe_intent); await wait(1500); inv = stripe.get((await byToken(x.token)).stripe_invoice);
  t('поздняя бронь картой: один платёж, счёт закрыт, одна дата', x.first_cents === 17000 && inv.status === 'paid' && inv.total === 17000 && inv.params.description.includes('Paiement en une fois'), inv);
  t('письмо: вся сумма получена, о второй половине ни слова', mails.findLast((m) => m.to[0] === 'late@example.com' && m.subject.includes('подтверждена')).text.includes('Вся сумма') && !mails.some((m) => m.to[0] === 'late@example.com' && /половин/i.test(m.text)));
  r = await A('POST', 'bookings', { house_id: 3, from: near, to: plus(on, 1), name: 'Сегодня', email: 'today@example.com', lang: 'fr', total: 20000 }); const td = r.body.booking.id;
  await A('PUT', 'codes', { gate: 'G77', boxes: { 3: 'K33' } }); await A('PUT', 'settings/terms', { code_hours: 48 }); r = await A('POST', `bookings/${td}/confirm`); await wait(800);
  t('подтвердили в день заезда: коды сразу, без расписания', got('today@example.com', 'codes d’accès') === 1 && mails.findLast((m) => m.to[0] === 'today@example.com').text.includes('K33'), mails.filter((m) => m.to[0] === 'today@example.com').map((m) => m.subject));
  t('перевод одним платежом', r.body.booking.first === 20000 && r.body.booking.second === 0);
  r = await A('POST', `bookings/${td}/paid`, { part: 'first' }); inv = stripe.get((await db(`SELECT stripe_invoice s FROM bookings WHERE id = ${td}`))[0].s); await wait(800);
  t('отметили: счёт закрыт, второй оплаты не появилось', inv.status === 'paid' && !(await row(td)).booking.second_paid_at && got('owner@example.com', 'оплачен полностью: Сегодня') === 0);
  await A('PUT', 'settings/terms', { code_hours: 4 });
  // заявка лежала, и до заезда осталось меньше двух недель
  r = await A('POST', 'bookings', { house_id: 3, from: plus(on, 30), to: plus(on, 32), name: 'Долго', email: 'slow@example.com', total: 30000 }); const slow = r.body.booking; await db(`DELETE FROM nights WHERE booking_id = ${slow.id}`); await db(`UPDATE bookings SET date_from = '${plus(on, 6)}', date_to = '${plus(on, 8)}' WHERE id = ${slow.id}`);
  r = await A('POST', `bookings/${slow.id}/confirm`); t('старую заявку подтвердили поздно: вся сумма', slow.second === 15000 && r.body.booking.first === 30000 && r.body.booking.second === 0, r.body);
  await A('PUT', 'texts', { lang: 'fr', texts: { 'rules.kitchen': 'Laissez la cuisine propre.', 'terms.tax': 'Taxe de séjour à régler sur place.' } });
  r = await api('GET', '/cgv'); t('CGV: уборка, правило двух недель, комиссия, правила проживания', ['40,00 €', 'moins de 14 jours', 'frais effectivement prélevés', 'Laissez la cuisine propre.', '50 %'].every((s) => r.body.includes(s)), r.body.slice(0, 1500));
  r = await api('GET', '/api/site?lang=fr'); t('правила и строка о сборе на сайте', r.body.texts['rules.kitchen'] && r.body.texts['terms.tax'] && r.body.contact.site_author === 'sharpink.co');

  console.log('\nКабинет');
  await A('PUT', 'calendar', { house_id: 3, close: ['2027-05-20', '2027-05-21', '2027-07-06'], open: [] });
  r = await api('GET', '/api/calendar'); t('закрытые хозяйкой даты видны гостю', r.body.taken[3].includes('2027-05-20') && !JSON.stringify(r.body).includes('name'));
  await A('PUT', 'calendar', { house_id: 3, close: [], open: ['2027-05-20', '2027-07-06'] });
  r = await api('GET', '/api/calendar'); t('открыла: свободно; бронь так не снять', !r.body.taken[3].includes('2027-05-20') && r.body.taken[3].includes('2027-07-06'));
  await A('PUT', 'texts', { lang: 'de', texts: { 'terms.cancel': 'Bis 30 Tage vorher kostenlos' } });
  t('правка текста меняет один язык', (await api('GET', '/api/site?lang=de')).body.texts['terms.cancel'].startsWith('Bis 30') && (await api('GET', '/api/site?lang=ru')).body.texts['terms.cancel'].startsWith('[До'));
  t('чужой ключ текста отклонён', (await A('PUT', 'texts', { lang: 'de', texts: { 'x.y': '1' } })).status === 400);
  await A('PUT', 'settings/rates', { cleaning: '5000' }); t('новая ставка сразу в расчёте', (await api('POST', '/api/quote', { house_id: 1, from: '2027-10-10', to: '2027-10-14', adults: 2 })).body.total === 37000);
  t('кривые настройки отклонены', (await A('PUT', 'settings/rates', { prepay_percent: 150 })).status === 400 && (await A('PUT', 'settings/contact', { instagram: 'javascript:alert(1)' })).status === 400);
  const s = await A('POST', 'seasons', { house_id: 1, from: '2027-11-01', to: '2027-11-30', price: 7000, min_nights: 2 });
  t('новый сезон открывает даты', (await api('POST', '/api/quote', { house_id: 1, from: '2027-11-10', to: '2027-11-12' })).body.ok && (await A('DELETE', `seasons/${s.body.id}`)).status === 200);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  // Местная среда Netlify портит двоичное тело запроса, на боевом сайте оно доходит целым.
  // Поэтому обработчик кабинета зовём напрямую: проверяется наш код, а не чужой мостик.
  const { admin } = await import('../src/admin.js');
  const { makeEnv, makeCtx } = await import('../src/platform.js');
  const up2 = async (type, data) => {
    const u = new URL(`${BASE}/api/admin/photos?kind=house&house_id=1`);
    const req = new Request(u, { method: 'POST', headers: { origin: BASE, cookie, 'content-type': type }, body: data });
    const ctx = makeCtx();
    try {
      const res = await admin(req, makeEnv(), ctx, u);
      await ctx.done();
      return { status: res.status, body: await res.json() };
    } catch (e) {
      return { status: e.status ?? 500, body: { error: { code: e.code, message: e.message } } };
    }
  };
  r = await up2('image/png', png);
  const pic = r.body.url ? await fetch(BASE + r.body.url) : null;
  t('фото загружается и отдаётся', pic?.headers.get('content-type') === 'image/png' && Buffer.from(await pic.arrayBuffer()).equals(png) && (await api('GET', '/api/site')).body.houses[0].photos.length === 1, r.body);
  t('не картинка отклонена', (await up2('image/png', Buffer.from('<script>'))).status === 400);
  await api('POST', '/api/event', { event: 'visit', lang: 'de', referrer: 'https://www.google.com/search?q=x' }); await api('POST', '/api/event', { event: 'whatsapp', lang: 'de' });
  r = await A('GET', 'stats'); t('статистика считает', r.body.sources[0].source === 'google.com' && r.body.events.some((e) => e.event === 'whatsapp'), r.body);
  r = await A('GET', 'export?from=2027-01-01&to=2027-12-31');
  t('таблица Excel скачивается', r.body.subarray(0, 2).toString() === 'PK');
  await A('POST', 'logout'); t('после выхода доступа нет', (await A('GET', 'bookings')).status === 401);

  console.log('\nБез ключей Stripe');
  await stop(); vars(false); await up();
  r = await book(1, '2027-10-20', '2027-10-23'); t('сайт и брони работают заявками', r.body.mode === 'request' && (await api('GET', '/api/site')).body.booking.card === false, r.body);
} catch (e) { bad.push('прогон прервался'); console.error(e); }
await stop(); stripe.close(); mailServer.close(); rmSync('.env', { force: true });
console.log(`\nПройдено ${ok}, сбоев ${bad.length}. Запросы ${stripe.checked ? 'сверены' : 'НЕ сверены'} с описанием Stripe API.`);
if (bad.length) console.log(bad.join('\n'));
process.exit(bad.length ? 1 : 0);
