// Счёт в Stripe. Одна функция syncInvoice приводит счёт к тому, что записано в нашей базе.
// Её можно вызывать сколько угодно раз: сделанное она пропустит, недоделанное доделает.
// Счёт один, оплат к нему привязывается две: первая и вторая половина.
import { addDays, diffDays, nightsBetween, parisNow } from './lib.js';
import { isLive, stripe, stripeReady } from './stripe.js';
import { guestMail, mailContext, ownerMail, put } from './mail.js';

const LINE_FR = {
  night: 'Hébergement, prix par nuit', extra_adult: 'Supplément adulte, par nuit', extra_child: 'Supplément enfant, par nuit',
  cleaning: 'Ménage', deposit: 'Dépôt de garantie (remboursable)', tax: 'Taxe de séjour, par adulte et par nuit', stay: 'Séjour',
};
const eur = (c) => (c / 100).toFixed(2).replace('.', ',') + ' €';
const fr = (d) => d.split('-').reverse().join('/');
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
export const getBooking = (env, id) => env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(id).first();

export function customerParams(b) {
  return {
    name: b.name, email: b.email, phone: cut(b.phone, 20), preferred_locales: ['fr'],
    ...(b.address ? { address: { line1: b.address } } : {}),
    metadata: { booking_id: b.id, booking_token: b.token },
  };
}

function invoiceParams(b, settings, houseFr) {
  const { business } = settings;
  const siren = business.siret.replace(/\D/g, '').slice(0, 9);
  const fields = [
    { name: 'Séjour', value: `${fr(b.date_from)} - ${fr(b.date_to)}` },
    siren && { name: 'SIREN', value: siren },
    business.status && { name: 'Statut', value: cut(business.status, 140) },
  ].filter(Boolean);
  const footer = [
    [business.name, business.address].filter(Boolean).join(', '),
    business.vat_note,
    business.iban && `Virement : ${business.holder || business.name}, IBAN ${business.iban}${business.bic ? `, BIC ${business.bic}` : ''}`,
  ].filter(Boolean).join('\n');
  // Вся сумма одним платежом: одна дата, через три дня или день заезда, если он раньше
  const last = b.second_due || [addDays(b.confirmed_on, 3), b.date_from].sort()[0];
  const schedule = b.second_cents ? `${houseFr}. Paiement en deux fois : ${eur(b.first_cents)} à la réservation, ${eur(b.second_cents)} avant le ${fr(b.second_due)}.`
    : `${houseFr}. Paiement en une fois : ${eur(b.total_cents)}${b.first_paid_at ? '' : ` avant le ${fr(last)}`}.`;
  const due = Math.max(Date.parse(last + 'T21:00:00Z'), Date.now() + 3_600_000);
  return {
    customer: b.stripe_customer, currency: 'eur', auto_advance: false, // Stripe сам ничего не шлёт и не списывает
    // Счёт «к отправке» Stripe создаёт только гостю с почтой. Без почты остаётся готовый PDF в кабинете.
    ...(b.email ? { collection_method: 'send_invoice', due_date: Math.floor(due / 1000) } : { collection_method: 'charge_automatically' }),
    pending_invoice_items_behavior: 'exclude', payment_settings: { payment_method_types: ['card'] },
    description: cut(schedule, 1500), footer: cut(footer, 5000), custom_fields: fields,
    metadata: { booking_id: b.id, booking_token: b.token },
  };
}

const linesFor = (b, houseFr) => {
  const saved = JSON.parse(b.lines);
  const list = saved.length ? saved : [{ code: 'stay', qty: 1, amount: b.total_cents }];
  const n = nightsBetween(b.date_from, b.date_to).length;
  return list.map((l) => ({
    amount: l.amount,
    description: cut(l.code === 'stay' || l.code === 'night'
      ? `${houseFr}. ${l.code === 'stay' ? `${LINE_FR.stay}, ${n} nuit(s)` : `${LINE_FR.night} : ${l.qty} × ${eur(l.unit)}`}`
      : `${LINE_FR[l.code] || l.code}${l.qty > 1 ? ` : ${l.qty} × ${eur(l.unit)}` : ''}`, 500),
  }));
};

const save = (env, id, fields) => {
  const keys = Object.keys(fields);
  return env.DB.prepare(`UPDATE bookings SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map((k) => fields[k]), id).run();
};

async function attach(env, b, part) {
  const paidAt = b[`${part}_paid_at`], method = b[`${part}_method`];
  if (!paidAt || b[`${part}_attached`]) return null;
  const idem = `${b.token}-${part}`;
  let params;
  if (method === 'card') {
    // Первая половина картой это наш PaymentIntent. Вторую картой гость платит прямо в счёте, она там уже учтена.
    if (part === 'second' || !b.stripe_intent) { await save(env, b.id, { [`${part}_attached`]: 1 }); return null; }
    params = { payment_intent: b.stripe_intent };
  } else {
    // Перевод или наличные: сообщаем Stripe, что деньги пришли мимо него
    const at = Math.floor(paidAt / 1000);
    const rec = await stripe(env, 'POST', 'payment_records/report_payment', {
      amount_requested: { value: b[`${part}_cents`], currency: 'eur' },
      initiated_at: at, outcome: 'guaranteed', guaranteed: { guaranteed_at: at }, customer_presence: 'off_session',
      customer_details: { customer: b.stripe_customer },
      payment_method_details: { type: 'custom', custom: { display_name: method === 'cash' ? 'Espèces' : 'Virement' } },
      processor_details: { type: 'custom', custom: { payment_reference: `reservation-${b.id}-${b.token.slice(0, 8)}-${part === 'first' ? 1 : 2}` } },
      metadata: { booking_id: b.id, part },
    }, `${idem}-record-2`);
    params = { payment_record: rec.id };
  }
  const inv = await stripe(env, 'POST', `invoices/${b.stripe_invoice}/attach_payment`, params, `${idem}-attach`);
  await save(env, b.id, { [`${part}_attached`]: 1 });
  return inv;
}

async function run(env, b, ctx) {
  const houseFr = ctx.texts[`house.${b.house_id}.name`]?.fr || `Hébergement ${b.house_id}`;
  if (b.live_mode !== null && b.live_mode !== isLive(env)) throw Object.assign(new Error('Бронь создана с ключами другого режима Stripe (тест/боевой)'), { stop: true });

  if (b.status === 'confirmed' && b.total_cents > 0) {
    if (!b.stripe_customer) {
      const c = await stripe(env, 'POST', 'customers', customerParams(b), `${b.token}-customer`);
      b.stripe_customer = c.id;
      await save(env, b.id, { stripe_customer: c.id, live_mode: isLive(env) });
    }
    if (!b.stripe_invoice) {
      const i = await stripe(env, 'POST', 'invoices', invoiceParams(b, ctx.settings, houseFr), `${b.token}-invoice`);
      b.stripe_invoice = i.id;
      await save(env, b.id, { stripe_invoice: i.id });
    }
    let inv = await stripe(env, 'GET', `invoices/${b.stripe_invoice}`);
    if (inv.status === 'draft') {
      if (inv.total === 0) inv = await stripe(env, 'POST', `invoices/${inv.id}/add_lines`, { lines: linesFor(b, houseFr) }, `${b.token}-lines`);
      if (inv.total !== b.total_cents) throw Object.assign(new Error(`Сумма в счёте ${inv.total} не совпала с бронью ${b.total_cents}`), { stop: true });
      // Номер счёт получает только здесь, поэтому брошенные оплаты не оставляют дыр в нумерации
      inv = await stripe(env, 'POST', `invoices/${inv.id}/finalize`, { auto_advance: false }, `${b.token}-finalize`);
    }
    inv = (await attach(env, b, 'first')) || inv;
    inv = (await attach(env, b, 'second')) || inv;
    await save(env, b.id, { invoice_number: inv.number, invoice_url: inv.hosted_invoice_url, invoice_pdf: inv.invoice_pdf, invoice_status: inv.status });
  }

  if (b.status === 'cancelled' && b.stripe_invoice) {
    let inv = await stripe(env, 'GET', `invoices/${b.stripe_invoice}`);
    if (inv.status === 'open') {
      inv = (await attach(env, b, 'first')) || inv;
      inv = (await attach(env, b, 'second')) || inv;
      if (inv.status === 'open' && !b.first_paid_at && !b.second_paid_at) {
        inv = await stripe(env, 'POST', `invoices/${inv.id}/void`, {}, `${b.token}-void`);
      } else if (inv.status === 'open' && inv.amount_remaining > 0) {
        // Счёт с частичной оплатой аннулировать нельзя: остаток закрываем корректировкой (avoir)
        await stripe(env, 'POST', 'credit_notes', { invoice: inv.id, amount: inv.amount_remaining, reason: 'order_change', email_type: 'none', memo: 'Annulation de la réservation' }, `${b.token}-credit`);
        inv = await stripe(env, 'GET', `invoices/${inv.id}`);
      }
    }
    await save(env, b.id, { invoice_status: inv.status });
  }
}

export async function syncInvoice(env, id) {
  if (!stripeReady(env)) return false;
  const now = Date.now();
  // Замок на минуту: вебхук и страница гостя могут прийти сюда одновременно
  const lock = await env.DB.prepare('UPDATE bookings SET sync_after = ? WHERE id = ? AND needs_sync = 1 AND sync_after <= ? RETURNING id').bind(now + 60_000, id, now).first();
  if (!lock) return false;
  const ctx = await mailContext(env);
  const b = await getBooking(env, id);
  try {
    await run(env, b, ctx);
    // Если за это время бронь изменилась (отметили оплату, отменили), остаётся needs_sync = 1 и пройдём ещё раз
    await env.DB.prepare(`UPDATE bookings SET needs_sync = CASE WHEN status = ? AND first_paid_at IS NOT DISTINCT FROM ?::bigint AND second_paid_at IS NOT DISTINCT FROM ?::bigint THEN 0 ELSE 1 END,
      sync_after = 0, sync_attempts = 0, sync_error = NULL WHERE id = ?`).bind(b.status, b.first_paid_at, b.second_paid_at, id).run();
    return true;
  } catch (e) {
    const tries = b.sync_attempts + 1;
    const wait = Math.min(6 * 3_600_000, 60_000 * 2 ** tries);
    await save(env, id, { sync_error: String(e.message).slice(0, 500), sync_attempts: tries, sync_after: now + wait, ...(e.stop ? { needs_sync: 0 } : {}) });
    console.error('invoice sync', id, e.message);
    if (tries === 3 || e.stop) {
      await put(env, [ownerMail(env, ctx, { key: `sync_problem:${id}:${now}`, booking: id, kind: 'owner_problem', subject: `Не получилось выписать счёт: ${b.name}`, body: `Бронь ${b.name}, ${b.date_from}. Ошибка: ${e.message}\nОткройте раздел «Счета» и нажмите «Повторить».` })]);
    }
    return false;
  }
}

// После подтверждения: счёт, потом письмо гостю. Письмо о переводе ждёт счёт, письмо об оплате картой уходит в любом случае.
export async function finishConfirmed(env, id) {
  let b = await getBooking(env, id);
  if (b.needs_sync) { await syncInvoice(env, id); b = await getBooking(env, id); }
  if (b.status !== 'confirmed') return;
  if (b.invoice_url || !b.needs_sync || b.first_method === 'card') {
    await put(env, [guestMail(env, await mailContext(env), b, 'confirmed')]);
  }
}

// До заезда меньше двух недель: вся сумма сразу, второй половины нет
export const payInFull = (terms, from, today = parisNow().today) => diffDays(today, from) < terms.full_days;
// До какого дня включительно отмена бесплатная. Срок не задан или уже прошёл — null
export function freeCancelUntil(terms, from, today = parisNow().today) {
  if (!terms.free_cancel_days) return null;
  const until = addDays(from, -terms.free_cancel_days);
  return until >= today ? until : null;
}
// Срок второй половины: за неделю до заезда
export function secondDue(terms, from, today = parisNow().today) {
  const due = addDays(from, -terms.second_due_days);
  return due > today ? due : from;
}
