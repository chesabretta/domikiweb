// Брони: расчёт, создание, оплата картой, подтверждение, отмена.
import { ApiError, bad, diffDays, email, int, lang, nightsBetween, parisNow, randomToken, range, str } from './lib.js';
import { quote } from './price.js';
import { getHouses, getSeasons, getSettings, } from './content.js';
import { isLive, stripe, stripeReady } from './stripe.js';
import { customerParams, finishConfirmed, freeCancelUntil, getBooking, payInFull, secondDue, syncInvoice } from './invoices.js';
import { day, describe, guestMail, mailContext, ownerMail, put, sendQueue } from './mail.js';
import { sendCodes } from './codes.js';

export { isDuplicate as isBusy } from './db.js'; // ночь уже занята: уникальный ключ не дал записать вторую
import { isDuplicate as isBusy } from './db.js';

export async function takenNights(env, from, to) {
  const { results } = await env.DB.prepare('SELECT house_id, night FROM nights WHERE night >= ? AND night < ?').bind(from, to).all();
  const map = new Map();
  for (const r of results) (map.get(r.house_id) || map.set(r.house_id, new Set()).get(r.house_id)).add(r.night);
  return map;
}

/* ---------- расчёт для формы ---------- */
export async function makeQuote(env, input) {
  const from = input.from, to = input.to;
  range(from, to, { today: parisNow().today });
  const houseId = int(input.house_id, 'домик', { min: 1 });
  const adults = int(input.adults ?? 1, 'взрослые', { min: 1, max: 50 });
  const children = int(input.children ?? 0, 'дети', { max: 50 });
  const [houses, seasons, settings, taken] = await Promise.all([getHouses(env), getSeasons(env), getSettings(env), takenNights(env, from, to)]);
  const house = houses.find((h) => h.id === houseId);
  if (!house) throw new ApiError(404, 'no_house', 'Такого домика нет');
  const full = payInFull(settings.terms, from);
  const calc = (h) => quote({ house: h, seasons: seasons.filter((s) => s.house_id === h.id), rates: settings.rates, from, to, adults, children, full });
  const q = calc(house);
  const free = !taken.get(house.id)?.size;
  const other = free ? [] : houses.filter((h) => h.id !== house.id && !taken.get(h.id)?.size)
    .map((h) => ({ house_id: h.id, q: calc(h) })).filter((x) => x.q.ok).map((x) => ({ house_id: x.house_id, total: x.q.total }));
  return {
    house, settings, q,
    out: { house_id: house.id, from, to, adults, children, free, alternatives: other, ...q, full_payment: q.second === 0,
      second_due: q.second ? secondDue(settings.terms, from) : null, free_cancel_until: freeCancelUntil(settings.terms, from) },
  };
}

const COLUMNS = ['token', 'house_id', 'date_from', 'date_to', 'status', 'source', 'name', 'phone', 'email', 'address', 'lang', 'adults', 'children',
  'comment', 'owner_note', 'lines', 'on_arrival', 'total_cents', 'first_cents', 'second_cents', 'second_due', 'hold_until', 'created_at'];

// Бронь и её ночи пишутся одной транзакцией. Если хоть одна ночь занята, не запишется ничего.
async function insertBooking(env, b) {
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO bookings(${COLUMNS.join(', ')}) VALUES(${COLUMNS.map(() => '?').join(', ')})`).bind(...COLUMNS.map((c) => b[c] ?? null)),
    env.DB.prepare('INSERT INTO nights(house_id, night, booking_id) SELECT ?1, night, (SELECT id FROM bookings WHERE token = ?2) FROM unnest(?3::text[]) AS night')
      .bind(b.house_id, b.token, nightsBetween(b.date_from, b.date_to)),
  ]);
  return env.DB.prepare('SELECT * FROM bookings WHERE token = ?').bind(b.token).first();
}

/* ---------- гость оставляет бронь на сайте ---------- */
export async function createFromSite(env, ctx, input) {
  if (input.website) throw bad('spam', 'Не получилось отправить'); // поле-ловушка, люди его не видят
  const guest = {
    name: str(input.name, 'имя', { required: true, max: 120 }),
    phone: str(input.phone, 'телефон', { required: true, max: 40 }),
    email: email(input.email, { required: true }),
    address: str(input.address, 'адрес', { required: true, max: 250 }),
    comment: str(input.comment, 'комментарий', { max: 1000 }),
    lang: lang(input.lang),
  };
  // Гость вернулся и поменял даты: отпускаем его же прошлую попытку, чтобы он не мешал сам себе
  if (typeof input.replaces === 'string' && input.replaces) await releaseByToken(env, input.replaces);

  const { house, settings, q, out } = await makeQuote(env, input);
  if (!q.ok) throw bad(q.problem, 'На эти даты забронировать нельзя', { quote: out });
  // Если гость видел другую сумму (хозяйка только что поменяла цену), не списываем молча
  if (input.expected_total !== undefined && input.expected_total !== q.total) throw new ApiError(409, 'price_changed', 'Цена изменилась, проверьте расчёт', { quote: out });

  const card = stripeReady(env) && q.first >= 50;
  const now = Date.now();
  const make = () => insertBooking(env, {
    ...guest, token: randomToken(), house_id: house.id, date_from: input.from, date_to: input.to,
    status: card ? 'hold' : 'request', source: 'site', adults: out.adults, children: out.children, owner_note: '',
    lines: JSON.stringify(q.lines), on_arrival: JSON.stringify(q.on_arrival),
    total_cents: q.total, first_cents: q.first, second_cents: q.second, second_due: out.second_due,
    hold_until: card ? now + settings.terms.hold_minutes * 60_000 : null, created_at: now,
  });
  let b;
  try { b = await make(); } catch (e) {
    if (!isBusy(e)) throw e;
    await releaseExpired(env, 5); // вдруг мешает чья-то просроченная оплата
    try { b = await make(); } catch (e2) {
      if (!isBusy(e2)) throw e2;
      throw new ApiError(409, 'busy', 'Эти даты уже заняты', { quote: (await makeQuote(env, input)).out });
    }
  }
  if (!card) return asRequest(env, ctx, b);

  try {
    const customer = await stripe(env, 'POST', 'customers', customerParams(b), `${b.token}-customer`);
    const intent = await stripe(env, 'POST', 'payment_intents', {
      amount: b.first_cents, currency: 'eur', customer: customer.id, allowed_payment_method_types: ['card'], receipt_email: b.email,
      description: `Séjour ${b.date_from} - ${b.date_to}, ${b.second_cents ? 'première moitié' : 'montant total'}`, metadata: { booking_id: b.id, booking_token: b.token },
    }, `${b.token}-intent`);
    await env.DB.prepare('UPDATE bookings SET stripe_customer = ?, stripe_intent = ?, live_mode = ? WHERE id = ?').bind(customer.id, intent.id, isLive(env), b.id).run();
    return { mode: 'card', token: b.token, client_secret: intent.client_secret, publishable_key: env.STRIPE_PUBLISHABLE_KEY, hold_until: b.hold_until, total: b.total_cents, first: b.first_cents };
  } catch (e) {
    // Stripe недоступен: бронь не теряем, она становится заявкой без оплаты
    console.error('stripe intent', e.message);
    await env.DB.prepare("UPDATE bookings SET status = 'request', hold_until = NULL WHERE id = ? AND status = 'hold'").bind(b.id).run();
    return asRequest(env, ctx, await getBooking(env, b.id), e.message);
  }
}

async function asRequest(env, ctx, b, why) {
  const m = await mailContext(env);
  await put(env, [
    guestMail(env, m, b, 'request'),
    ownerMail(env, m, { key: `owner_request:${b.id}`, booking: b.id, kind: 'owner_request', subject: `Новая заявка: ${b.name}, ${day(b.date_from)}`, body: `${describe(m, b)}\n\nОплаты нет${why ? `: карта не сработала (${why})` : ''}. Даты заняты, пока вы не подтвердите или не отклоните заявку.` }),
  ]);
  ctx.waitUntil(sendQueue(env));
  return { mode: 'request', token: b.token, total: b.total_cents, first: b.first_cents };
}

/* ---------- оплата картой ---------- */
// Единственное место, где бронь становится оплаченной картой. Верим только ответу самого Stripe, а не браузеру.
export async function applyIntent(env, ctx, b, intent) {
  if (intent.status !== 'succeeded') return;
  if (intent.id !== b.stripe_intent || intent.currency !== 'eur' || intent.amount_received !== b.first_cents) {
    console.error('intent mismatch', b.id, intent.id);
    return;
  }
  const now = Date.now();
  const done = await env.DB.prepare(`UPDATE bookings SET status = 'confirmed', confirmed_at = ?1, confirmed_on = ?2, first_paid_at = ?1, first_method = 'card', hold_until = NULL,
    needs_sync = 1, sync_after = 0 WHERE id = ?3 AND status = 'hold' RETURNING id`).bind(now, parisNow(now).today, b.id).first();
  if (!done) {
    const cur = await getBooking(env, b.id);
    if (cur.status !== 'confirmed' && !cur.first_paid_at) await lateMoney(env, cur, intent, now);
  } else {
    const m = await mailContext(env);
    const fresh = await getBooking(env, b.id);
    await put(env, [ownerMail(env, m, { key: `owner_paid:${b.id}`, booking: b.id, kind: 'owner_paid', subject: `Новая бронь оплачена: ${b.name}, ${day(b.date_from)}`, body: `${describe(m, fresh)}\n\n${fresh.second_cents ? 'Первая половина' : 'Вся сумма'} оплачена картой, даты закрыты. Делать ничего не нужно.` })]);
  }
  ctx.waitUntil(finishConfirmed(env, b.id).then(() => sendCodes(env, b.id)).then(() => sendQueue(env)));
}

// Деньги пришли по уже закрытой брони. Если даты ещё свободны, бронь оживает, если нет, сразу возвращаем деньги.
async function lateMoney(env, b, intent, now) {
  const m = await mailContext(env);
  if (b.status === 'expired') {
    try {
      await env.DB.batch([
        env.DB.prepare('INSERT INTO nights(house_id, night, booking_id) SELECT ?1, night, ?2 FROM unnest(?3::text[]) AS night').bind(b.house_id, b.id, nightsBetween(b.date_from, b.date_to)),
        env.DB.prepare(`UPDATE bookings SET status = 'confirmed', confirmed_at = ?1, confirmed_on = ?2, first_paid_at = ?1, first_method = 'card', needs_sync = 1, sync_after = 0, closed_at = NULL WHERE id = ?3`).bind(now, parisNow(now).today, b.id),
        ...[ownerMail(env, m, { key: `owner_paid:${b.id}`, booking: b.id, kind: 'owner_paid', subject: `Новая бронь оплачена: ${b.name}, ${day(b.date_from)}`, body: describe(m, b) })].filter(Boolean),
      ]);
      return;
    } catch (e) { if (!isBusy(e)) throw e; }
  }
  await stripe(env, 'POST', 'refunds', { payment_intent: intent.id, metadata: { booking_id: b.id } }, `${b.token}-late-refund`);
  await put(env, [
    guestMail(env, m, b, 'refunded'),
    ownerMail(env, m, { key: `owner_refund:${b.id}`, booking: b.id, kind: 'owner_problem', subject: `Оплата возвращена гостю: ${b.name}`, body: `${describe(m, b)}\n\nОплата пришла, когда даты уже были заняты или бронь закрыта. Деньги автоматически возвращены на карту.` }),
  ]);
}

export async function checkByToken(env, ctx, token) {
  let b = await byToken(env, token);
  if (b.status === 'hold' && b.stripe_intent && stripeReady(env)) {
    await applyIntent(env, ctx, b, await stripe(env, 'GET', `payment_intents/${b.stripe_intent}`));
    b = await byToken(env, token);
  }
  return guestView(b);
}
export async function byToken(env, token) {
  const b = /^[0-9a-f]{48}$/.test(token) && (await env.DB.prepare('SELECT * FROM bookings WHERE token = ?').bind(token).first());
  if (!b) throw new ApiError(404, 'not_found', 'Бронь не найдена');
  return b;
}
export const guestView = (b) => ({
  status: b.status, house_id: b.house_id, from: b.date_from, to: b.date_to, total: b.total_cents, first: b.first_cents, second: b.second_cents,
  second_due: b.second_due, first_paid: Boolean(b.first_paid_at), second_paid: Boolean(b.second_paid_at), invoice_url: b.invoice_url, hold_until: b.hold_until,
});

/* ---------- освобождение придержанных дат ---------- */
// Сначала отменяем оплату в Stripe и только потом открываем даты. Иначе гость мог бы заплатить за уже отданный домик.
export async function releaseHold(env, b) {
  if (b.status !== 'hold') return b.status;
  if (b.stripe_intent) {
    let intent;
    try { intent = await stripe(env, 'POST', `payment_intents/${b.stripe_intent}/cancel`); }
    catch {
      try { intent = await stripe(env, 'GET', `payment_intents/${b.stripe_intent}`); }
      catch (e2) {
        if (e2.status !== 404) return 'hold'; // Stripe молчит: даты пока держим
        intent = { status: 'canceled' }; // оплаты с таким номером в этом аккаунте нет (сменили ключи)
      }
    }
    if (intent.status === 'succeeded') {
      const jobs = [];
      await applyIntent(env, { waitUntil: (p) => jobs.push(p) }, b, intent);
      await Promise.allSettled(jobs);
      return 'confirmed';
    }
    if (intent.status !== 'canceled') return 'hold';
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE bookings SET status = 'expired', closed_at = ? WHERE id = ? AND status = 'hold'").bind(Date.now(), b.id),
    env.DB.prepare("DELETE FROM nights WHERE booking_id = ?1 AND (SELECT status FROM bookings WHERE id = ?1) = 'expired'").bind(b.id),
  ]);
  return 'expired';
}
export async function releaseByToken(env, token) {
  const b = await byToken(env, token);
  return releaseHold(env, b);
}
export async function releaseExpired(env, max) {
  const { results } = await env.DB.prepare("SELECT * FROM bookings WHERE status = 'hold' AND hold_until < ? ORDER BY hold_until LIMIT ?").bind(Date.now(), max).all();
  for (const b of results) await releaseHold(env, b);
  return results.length;
}

/* ---------- действия хозяйки ---------- */
export async function createByOwner(env, input) {
  range(input.from, input.to, { max: 365 });
  const houseId = int(input.house_id, 'домик', { min: 1 });
  const [houses, seasons, settings] = await Promise.all([getHouses(env, false), getSeasons(env), getSettings(env)]);
  const house = houses.find((h) => h.id === houseId);
  if (!house) throw new ApiError(404, 'no_house', 'Такого домика нет');
  const adults = int(input.adults ?? 1, 'взрослые', { min: 1, max: 50 });
  const children = int(input.children ?? 0, 'дети', { max: 50 });
  const total = int(input.total, 'сумма', { min: 0, max: 10_000_000 });
  // Если сумма совпала с расчётом, в счёт попадёт подробная разбивка, если договорились о другой, одна строка
  const q = quote({ house, seasons: seasons.filter((s) => s.house_id === house.id), rates: settings.rates, from: input.from, to: input.to, adults, children });
  const same = q.total === total && q.lines.length > 0;
  const first = payInFull(settings.terms, input.from) ? total : Math.round((total * settings.rates.prepay_percent) / 100);
  try {
    return await insertBooking(env, {
      token: randomToken(), house_id: house.id, date_from: input.from, date_to: input.to, status: 'request', source: 'owner',
      name: str(input.name, 'имя', { required: true, max: 120 }), phone: str(input.phone, 'телефон', { max: 40 }), email: email(input.email),
      address: str(input.address, 'адрес', { max: 250 }), comment: '', owner_note: str(input.owner_note, 'заметка', { max: 1000 }), lang: lang(input.lang),
      adults, children, lines: JSON.stringify(same ? q.lines : []), on_arrival: JSON.stringify(q.on_arrival),
      total_cents: total, first_cents: first, second_cents: total - first, second_due: total - first ? secondDue(settings.terms, input.from) : null, created_at: Date.now(),
    });
  } catch (e) {
    if (isBusy(e)) throw new ApiError(409, 'busy', 'Эти даты уже заняты');
    throw e;
  }
}

export async function confirmBooking(env, ctx, id) {
  const { terms } = await getSettings(env);
  const b = await must(env, id);
  const now = Date.now(), { today } = parisNow(now);
  // Заявка могла пролежать: если до заезда осталось меньше двух недель, счёт сразу на всю сумму
  const full = !b.second_cents || payInFull(terms, b.date_from, today);
  const ok = await env.DB.prepare(`UPDATE bookings SET status = 'confirmed', confirmed_at = ?, confirmed_on = ?, first_cents = ?, second_cents = ?, second_due = ?, needs_sync = ?, sync_after = 0 WHERE id = ? AND status = 'request' RETURNING id`)
    .bind(now, today, full ? b.total_cents : b.first_cents, full ? 0 : b.second_cents, full ? null : secondDue(terms, b.date_from, today), stripeReady(env) ? 1 : 0, id).first();
  if (!ok) throw new ApiError(409, 'wrong_status', 'Подтвердить можно только заявку');
  await finishConfirmed(env, id);
  await sendCodes(env, id); // заезд уже сегодня: коды сразу, не дожидаясь расписания
  ctx.waitUntil(sendQueue(env));
  return getBooking(env, id);
}

export async function declineBooking(env, ctx, id) {
  const ok = await close(env, id, 'request', 'declined');
  if (!ok) throw new ApiError(409, 'wrong_status', 'Отклонить можно только заявку');
  const b = await getBooking(env, id);
  await put(env, [guestMail(env, await mailContext(env), b, 'declined')]);
  ctx.waitUntil(sendQueue(env));
  return { booking: b, waitlist: await waitingFor(env, b) };
}

export async function cancelBooking(env, ctx, id) {
  const before = await must(env, id);
  if (before.status === 'hold') {
    const s = await releaseHold(env, before);
    if (s !== 'expired') throw new ApiError(409, 'wrong_status', s === 'confirmed' ? 'Гость только что оплатил эту бронь' : 'Оплата ещё идёт, попробуйте через минуту');
    return { booking: await getBooking(env, id), waitlist: await waitingFor(env, before), refund: null };
  }
  const ok = await close(env, id, 'confirmed', 'cancelled');
  if (!ok) throw new ApiError(409, 'wrong_status', 'Эту бронь нельзя отменить');
  if (before.stripe_invoice && stripeReady(env)) {
    await env.DB.prepare('UPDATE bookings SET needs_sync = 1, sync_after = 0 WHERE id = ?').bind(id).run();
    await syncInvoice(env, id);
  }
  const b = await getBooking(env, id);
  await put(env, [guestMail(env, await mailContext(env), b, 'cancelled')]);
  ctx.waitUntil(sendQueue(env));
  return { booking: b, waitlist: await waitingFor(env, b), refund: await refundHint(env, b) };
}

async function close(env, id, from, to) {
  const [r] = await env.DB.batch([
    env.DB.prepare('UPDATE bookings SET status = ?, closed_at = ? WHERE id = ? AND status = ? RETURNING id').bind(to, Date.now(), id, from),
    env.DB.prepare('DELETE FROM nights WHERE booking_id = ?1 AND (SELECT status FROM bookings WHERE id = ?1) = ?2').bind(id, to),
  ]);
  return r.results.length > 0;
}

// Что и как вернуть: карта возвращается кнопкой в Stripe, перевод хозяйка возвращает сама
// По договору из возврата на карту вычитается комиссия, которую Stripe фактически списал: её берём у самого Stripe
export async function refundHint(env, b) {
  const card = (b.first_method === 'card' ? b.first_cents : 0) + (b.second_method === 'card' ? b.second_cents : 0);
  const transfer = (b.first_method && b.first_method !== 'card' ? b.first_cents : 0) + (b.second_method && b.second_method !== 'card' ? b.second_cents : 0);
  if (!card && !transfer) return null;
  const t = b.live_mode ? '' : 'test/';
  let fee = null;
  if (card && b.stripe_customer && stripeReady(env)) {
    try {
      const { data } = await stripe(env, 'GET', 'charges', { customer: b.stripe_customer, limit: 20, expand: ['data.balance_transaction'] });
      const ok = data.filter((c) => c.status === 'succeeded');
      if (ok.length && ok.every((c) => c.balance_transaction?.fee !== undefined)) fee = ok.reduce((s, c) => s + c.balance_transaction.fee, 0);
    } catch (e) { console.error('fee', e.message); }
  }
  return { card, fee, card_refund: fee === null ? null : Math.max(0, card - fee), transfer, stripe_url: card ? `https://dashboard.stripe.com/${t}${b.stripe_invoice ? `invoices/${b.stripe_invoice}` : `payments/${b.stripe_intent}`}` : null };
}

export async function markPaid(env, id, part, method) {
  if (!['first', 'second'].includes(part)) throw bad('bad_part', 'Какая половина: first или second');
  if (!['transfer', 'cash'].includes(method)) throw bad('bad_method', 'Способ: transfer или cash');
  const ok = await env.DB.prepare(`UPDATE bookings SET ${part}_paid_at = ?, ${part}_method = ?, needs_sync = CASE WHEN stripe_invoice IS NOT NULL THEN 1 ELSE needs_sync END, sync_after = 0
    WHERE id = ? AND status = 'confirmed' AND ${part}_paid_at IS NULL RETURNING id`).bind(Date.now(), method, id).first();
  if (!ok) throw new ApiError(409, 'wrong_status', 'Эта половина уже отмечена или бронь не подтверждена');
  await syncInvoice(env, id);
  return getBooking(env, id);
}

export async function waitingFor(env, b) {
  const { results } = await env.DB.prepare("SELECT * FROM waitlist WHERE house_id = ? AND status = 'waiting' AND date_from < ? AND date_to > ? ORDER BY id").bind(b.house_id, b.date_to, b.date_from).all();
  if (!results.length) return [];
  const { results: busy } = await env.DB.prepare('SELECT night FROM nights WHERE house_id = ? AND night >= ? AND night < ?')
    .bind(b.house_id, results.map((w) => w.date_from).sort()[0], results.map((w) => w.date_to).sort().at(-1)).all();
  const set = new Set(busy.map((x) => x.night));
  return results.map((w) => ({ ...w, free: nightsBetween(w.date_from, w.date_to).every((n) => !set.has(n)) }));
}

export async function must(env, id) {
  const b = await getBooking(env, id);
  if (!b) throw new ApiError(404, 'not_found', 'Бронь не найдена');
  return b;
}

/* ---------- вебхук Stripe ---------- */
export async function onStripeEvent(env, ctx, event) {
  const o = event.data?.object;
  if (event.type === 'payment_intent.succeeded') {
    const b = await env.DB.prepare('SELECT * FROM bookings WHERE stripe_intent = ?').bind(o.id).first();
    // Содержимое события не берём на веру: спрашиваем Stripe о текущем состоянии
    if (b) await applyIntent(env, ctx, b, await stripe(env, 'GET', `payment_intents/${o.id}`));
  } else if (event.type === 'invoice.paid') {
    const b = await env.DB.prepare("SELECT * FROM bookings WHERE stripe_invoice = ? AND status = 'confirmed'").bind(o.id).first();
    if (!b || (b.first_paid_at && (b.second_paid_at || !b.second_cents))) return;
    const inv = await stripe(env, 'GET', `invoices/${o.id}`);
    if (inv.status !== 'paid') return;
    // Гость доплатил картой прямо в счёте: закрываем всё, что ещё не отмечено
    const now = Date.now();
    await env.DB.prepare(`UPDATE bookings SET first_attached = 1, second_attached = 1, invoice_status = 'paid',
      first_method = CASE WHEN first_paid_at IS NULL THEN 'card' ELSE first_method END, second_method = CASE WHEN second_paid_at IS NULL AND second_cents > 0 THEN 'card' ELSE second_method END,
      first_paid_at = COALESCE(first_paid_at, ?1), second_paid_at = CASE WHEN second_cents > 0 THEN COALESCE(second_paid_at, ?1) END WHERE id = ?2`).bind(now, b.id).run();
    const m = await mailContext(env);
    await put(env, [ownerMail(env, m, { key: `owner_full:${b.id}`, booking: b.id, kind: 'owner_paid', subject: `Счёт оплачен полностью: ${b.name}`, body: describe(m, b) })]);
    ctx.waitUntil(sendQueue(env));
  } else if (event.type === 'charge.refunded') {
    const b = await env.DB.prepare('SELECT * FROM bookings WHERE stripe_intent = ?1 OR (?2::text IS NOT NULL AND stripe_customer = ?2) LIMIT 1').bind(o.payment_intent ?? '', o.customer ?? null).first();
    if (!b) return;
    const charge = await stripe(env, 'GET', `charges/${o.id}`);
    await env.DB.prepare('INSERT INTO refunds(charge_id, booking_id, cents) VALUES(?, ?, ?) ON CONFLICT(charge_id) DO UPDATE SET cents = excluded.cents').bind(o.id, b.id, charge.amount_refunded).run();
  }
}
