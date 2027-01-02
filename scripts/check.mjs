// npm run check: проходит все денежные сценарии на НАСТОЯЩЕМ Stripe в тестовом режиме, ключом из .env.
// Работает на локальной базе разработки и очищает её перед прогоном: там только данные для примера.
// Боевую базу и боевые деньги не трогает: с ключом sk_live_ просто не запускается. Писем не шлёт.
import { createServer } from 'node:http';
import { createHmac, pbkdf2Sync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { NetlifyDev } from '@netlify/dev';
import { ownerSql } from './owner.mjs';
import { form } from '../src/stripe.js';

// В облачной среде запросы к Stripe идут через прокси: без этого флага fetch его не видит.
// Перезапускаемся с ним один раз. На обычном компьютере прокси нет и ничего не меняется
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, [new URL(import.meta.url).pathname, ...process.argv.slice(2)],
    { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
  process.exit(r.status ?? 1);
}

const PORT = 8795, BASE = `http://localhost:${PORT}`, HOOK = 'whsec_check', PASS = 'check-password';
const hide = (s) => String(s).replace(/\b(sk|rk|pk|whsec|re)_[A-Za-z0-9_]{6,}/g, '$1_***');
const quit = (s) => { console.error(s); process.exit(1); };

if (!existsSync('.env')) quit('Нет файла .env. Скопируй .env.example в .env и впиши тестовый ключ Stripe.');
const was = readFileSync('.env', 'utf8');
const vars = Object.fromEntries(was.split(/\r?\n/).map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*"?([^"#\s]*)"?/)).filter(Boolean).map((m) => [m[1], m[2]]));
const KEY = vars.STRIPE_SECRET_KEY || '';
if (!/^(sk|rk)_test_/.test(KEY)) quit(KEY.includes('_live_')
  ? 'Стоп: в .env боевой ключ. Проверка идёт только с sk_test_, иначе спишутся настоящие деньги.'
  : 'В .env нет ключа sk_test_. Он берётся на dashboard.stripe.com/test/apikeys.');

// На время прогона подменяем окружение: свой секрет вебхука, почта выключена. Исходный .env вернём в конце.
// Пишем и в файл, и в process.env: функции берут переменные из окружения процесса
const lines = [
  `STRIPE_SECRET_KEY=${KEY}`,
  `STRIPE_PUBLISHABLE_KEY=${vars.STRIPE_PUBLISHABLE_KEY || 'pk_test_x'}`,
  vars.STRIPE_API_BASE ? `STRIPE_API_BASE=${vars.STRIPE_API_BASE}` : '',
  `STRIPE_WEBHOOK_SECRET=${HOOK}`, 'RESEND_API_KEY=', 'DEV=1',
].filter(Boolean);
writeFileSync('.env', lines.join('\n') + '\n');
for (const l of lines) { const i = l.indexOf('='); process.env[l.slice(0, i)] = l.slice(i + 1); }

const version = readFileSync(new URL('../src/stripe.js', import.meta.url), 'utf8').match(/VERSION = '([^']+)'/)[1];
async function stripe(method, path, params = {}) {
  const res = await fetch(`${vars.STRIPE_API_BASE || 'https://api.stripe.com'}/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${KEY}`, 'stripe-version': version, 'content-type': 'application/x-www-form-urlencoded' },
    body: method === 'POST' ? form(params).toString() : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe, ${path.replace(/\w+_\w{8,}/g, '...')}: ${data.error?.message}`);
  return data;
}

let dev, server, cookie = '';
const db = async (sql) => (await dev.db.query(sql)).rows;
async function api(method, path, body, headers = {}) {
  const res = await fetch(BASE + path, { method, headers: { origin: BASE, cookie, ...headers }, body: typeof body === 'string' ? body : body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
  if (!res.ok) throw new Error(`${path}: ${data.error?.message || res.status}`);
  return data;
}
const A = (m, p, b) => api(m, `/api/admin/${p}`, b);
// То же, что на боевом сайте присылает Stripe: событие с подписью. Данные сервер всё равно перечитывает у Stripe сам
function hook(type, id) {
  const body = JSON.stringify({ type, data: { object: id } }), t = Math.floor(Date.now() / 1000);
  return api('POST', '/api/stripe/webhook', body, { 'stripe-signature': `t=${t},v1=${createHmac('sha256', HOOK).update(`${t}.${body}`).digest('hex')}` });
}

let good = 0; const fails = [];
async function step(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error('получилось не то, что ожидалось'); good++; console.log(`  ок    ${name}`); return r; }
  catch (e) { fails.push(name); console.log(`  СБОЙ  ${name}\n        ${hide(e.message)}`); }
}
const plus = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const row = async (id) => (await A('GET', `bookings/${id}`)).booking;
const raw = async (id) => (await db(`SELECT * FROM bookings WHERE id = ${id}`))[0];
const guest = { name: 'Check Test', phone: '+49 30 000000', email: 'check@example.com', address: 'Teststr. 1, Berlin', lang: 'de', adults: 2, children: 0 };

let inv, second;
try {
  console.log('Поднимаю сайт на чистой базе, это около минуты...');
  dev = new NetlifyDev({ projectRoot: process.cwd(), logger: { log() {}, error() {}, warn() {}, debug() {} } });
  await dev.start();
  await dev.db.applyMigrations('netlify/database/migrations');
  await dev.db.reset();
  await dev.db.applyMigrations('netlify/database/migrations');
  await dev.db.exec(readFileSync('seed/demo.sql', 'utf8'));
  await dev.db.exec(`${ownerSql('check', PASS)}
    DELETE FROM seasons;
    INSERT INTO seasons(house_id, date_from, date_to, price_cents, min_nights)
    SELECT id, '${plus(1)}', '${plus(200)}', 8000, 1 FROM houses;`);

  server = createServer(async (req, res) => {
    const chunks = [];
    if (req.method !== 'GET' && req.method !== 'HEAD') for await (const c of req) chunks.push(c);
    const out = await dev.handle(new Request(BASE + req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    if (!out) { res.writeHead(404); return res.end('нет'); }
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(out.body ? Buffer.from(await out.arrayBuffer()) : null);
  });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  for (let i = 0; ; i++) { try { if ((await fetch(`${BASE}/api/calendar`)).ok) break; } catch {} if (i > 120) throw new Error('Сервер не поднялся'); await new Promise((r) => setTimeout(r, 500)); }
  await A('POST', 'login', { login: 'check', key: pbkdf2Sync(PASS, 'domiki:check', 600_000, 32, 'sha256').toString('hex') });

  console.log('\nКарта');
  let b;
  await step('форма карты открывается на половину суммы', async () => {
    const r = await api('POST', '/api/bookings', { ...guest, house_id: 1, from: plus(40), to: plus(44) });
    if (r.mode !== 'card') throw new Error((await db("SELECT body FROM emails WHERE kind = 'owner_request'"))[0]?.body.match(/карта не сработала \((.*?)\)/)?.[1] || 'карта не включилась');
    b = (await db(`SELECT * FROM bookings WHERE token = '${r.token}'`))[0];
    const pi = await stripe('GET', `payment_intents/${b.stripe_intent}`);
    return pi.amount === b.first_cents && pi.amount * 2 === b.total_cents;
  });
  if (b) {
    await step('карта 4242: бронь подтвердилась сама', async () => {
      await stripe('POST', `payment_intents/${b.stripe_intent}/confirm`, { payment_method: 'pm_card_visa', return_url: BASE });
      return (await api('POST', `/api/bookings/${b.token}/check`)).status === 'confirmed';
    });
    await step('один счёт на всю сумму, половина оплачена', async () => {
      for (let i = 0; i < 20 && !(await row(b.id)).invoice?.number; i++) await new Promise((r) => setTimeout(r, 700));
      const x = await row(b.id); if (x.invoice_error) throw new Error(x.invoice_error);
      b = await raw(b.id); inv = await stripe('GET', `invoices/${b.stripe_invoice}`);
      return inv.total === b.total_cents && inv.amount_paid === b.first_cents && inv.amount_remaining === b.second_cents && inv.status === 'open';
    });
    await step('доплата картой по счёту: списалась только вторая половина', async () => {
      const pm = await stripe('POST', 'payment_methods/pm_card_visa/attach', { customer: b.stripe_customer });
      inv = await stripe('POST', `invoices/${b.stripe_invoice}/pay`, { payment_method: pm.id });
      return inv.status === 'paid' && inv.amount_paid === b.total_cents;
    });
    await step('в кабинете вторая половина отметилась сама', async () => { await hook('invoice.paid', { id: b.stripe_invoice }); return (await row(b.id)).second_method === 'card'; });
  }
  await step('отказ банка: брони нет, «назад» открывает даты', async () => {
    const r = await api('POST', '/api/bookings', { ...guest, house_id: 2, from: plus(40), to: plus(43) });
    const x = (await db(`SELECT * FROM bookings WHERE token = '${r.token}'`))[0];
    const err = await stripe('POST', `payment_intents/${x.stripe_intent}/confirm`, { payment_method: 'pm_card_chargeDeclined', return_url: BASE }).then(() => null, (e) => e);
    if (!err || (await api('POST', `/api/bookings/${r.token}/check`)).status !== 'hold') return false;
    await api('POST', `/api/bookings/${r.token}/release`);
    return (await stripe('GET', `payment_intents/${x.stripe_intent}`)).status === 'canceled' && (await api('POST', '/api/quote', { house_id: 2, from: plus(40), to: plus(43) })).free;
  });

  console.log('\nПеревод');
  const manual = async (house_id, from, to, email) => {
    const r = await A('POST', 'bookings', { ...guest, house_id, from: plus(from), to: plus(to), email, total: 40001 });
    const x = (await A('POST', `bookings/${r.booking.id}/confirm`, {})).booking;
    if (x.invoice_error) throw new Error(x.invoice_error);
    return raw(x.id);
  };
  const paid = async (x, part) => {
    const r = (await A('POST', `bookings/${x.id}/paid`, { part, method: 'transfer' })).booking;
    if (r.invoice_error) throw new Error(r.invoice_error);
    return stripe('GET', `invoices/${x.stripe_invoice}`);
  };
  await step('бронь после звонка: счёт выписан', async () => { b = await manual(3, 40, 44, 'check2@example.com'); return Boolean(b.invoice_number && b.invoice_pdf); });
  second = b?.invoice_number;
  await step('первый перевод виден в счёте', async () => (await paid(b, 'first')).amount_paid === b.first_cents);
  await step('второй перевод: счёт закрыт', async () => (await paid(b, 'second')).status === 'paid');
  await step('гость без почты: счёт и PDF есть', async () => { const x = await manual(3, 50, 52, ''); return Boolean(x.invoice_number && x.invoice_pdf); });

  console.log('\nОтмена и возврат');
  await step('отмена без оплаты: счёт аннулирован', async () => {
    const x = await manual(2, 60, 62, 'check3@example.com');
    await A('POST', `bookings/${x.id}/cancel`, {});
    return (await stripe('GET', `invoices/${x.stripe_invoice}`)).status === 'void';
  });
  await step('меньше двух недель до заезда: вся сумма одним платежом', async () => {
    const r = await api('POST', '/api/bookings', { ...guest, house_id: 1, from: plus(6), to: plus(8) });
    const x = (await db(`SELECT * FROM bookings WHERE token = '${r.token}'`))[0];
    await stripe('POST', `payment_intents/${x.stripe_intent}/confirm`, { payment_method: 'pm_card_visa', return_url: BASE });
    await api('POST', `/api/bookings/${r.token}/check`);
    for (let i = 0; i < 20 && !(await row(x.id)).invoice?.number; i++) await new Promise((q) => setTimeout(q, 700));
    const y = await row(x.id); if (y.invoice_error) throw new Error(y.invoice_error);
    return x.first_cents === x.total_cents && (await stripe('GET', `invoices/${(await raw(x.id)).stripe_invoice}`)).status === 'paid';
  });
  await step('отмена после половины картой: остаток с гостя не требуется', async () => {
    const r = await api('POST', '/api/bookings', { ...guest, house_id: 2, from: plus(70), to: plus(73) });
    b = (await db(`SELECT * FROM bookings WHERE token = '${r.token}'`))[0];
    await stripe('POST', `payment_intents/${b.stripe_intent}/confirm`, { payment_method: 'pm_card_visa', return_url: BASE });
    await api('POST', `/api/bookings/${r.token}/check`);
    for (let i = 0; i < 20 && !(await row(b.id)).invoice?.number; i++) await new Promise((q) => setTimeout(q, 700));
    const c = await A('POST', `bookings/${b.id}/cancel`, {});
    if (c.booking.invoice_error) throw new Error(c.booking.invoice_error);
    const i = await stripe('GET', `invoices/${(await raw(b.id)).stripe_invoice}`);
    b.refund = c.refund;
    return i.amount_remaining === 0 && c.refund.card === b.first_cents && !c.booking.second_paid_at;
  });
  await step('к возврату посчитана сумма за вычетом комиссии Stripe', async () => {
    if (b.refund.fee === null) throw new Error('Stripe не отдал комиссию');
    return b.refund.fee > 0 && b.refund.card_refund === b.first_cents - b.refund.fee;
  });
  await step('возврат на карту отметился в кабинете', async () => {
    const f = await stripe('POST', 'refunds', { payment_intent: b.stripe_intent });
    await hook('charge.refunded', { id: f.charge, payment_intent: b.stripe_intent, customer: b.stripe_customer });
    return (await row(b.id)).refunded === b.first_cents;
  });

  if (inv?.number && second && inv.number.split('-')[0] !== second.split('-')[0]) {
    console.log('\nВнимание: Stripe нумерует счета отдельно по каждому клиенту. На боевом аккаунте переключить на нумерацию по всему аккаунту (dashboard.stripe.com/settings/billing/invoice).');
  }
} catch (e) {
  fails.push('проверка прервалась');
  console.error(hide(e.message));
} finally {
  writeFileSync('.env', was);   // возвращаем окружение как было, вместе с ключами
  try { const { closeDb } = await import('../src/db.js'); await closeDb(); } catch {}
  if (server) await new Promise((r) => server.close(r));
  if (dev) await dev.stop().catch(() => {});
  try { rmSync('.check-state', { recursive: true, force: true }); } catch {}
}
console.log(fails.length
  ? `\nРаботает ${good}, сбоев ${fails.length}. Ключей в этом выводе нет, его можно пересылать.`
  : `\nВсё работает: ${good} из ${good}. Деньги тестовые, боевая база не тронута.`);
process.exit(fails.length ? 1 : 0);
