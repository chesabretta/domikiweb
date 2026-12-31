// Имитация Stripe для автотестов: помнит состояние и отказывает там же, где откажет настоящий.
// Если в STRIPE_SPEC указать путь к openapi/spec3.json из github.com/stripe/openapi, каждый запрос сверяется с официальным описанием.
import { createServer } from 'node:http';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const spec = process.env.STRIPE_SPEC && existsSync(process.env.STRIPE_SPEC) ? JSON.parse(readFileSync(process.env.STRIPE_SPEC, 'utf8')) : null;
const deref = (x) => (x?.$ref ? deref(x.$ref.split('/').slice(1).reduce((a, k) => a[k], spec)) : x);

function nest(params) {
  const out = {};
  for (const [k, v] of params) {
    const path = k.replace(/\]/g, '').split('[');
    let o = out;
    path.forEach((p, i) => { if (i === path.length - 1) o[p] = v; else o = o[p] ||= {}; });
  }
  return out;
}
function check(schema, v, at) {
  schema = deref(schema);
  if (schema.anyOf) {
    const errs = [];
    for (const s of schema.anyOf) { try { return check(s, v, at); } catch (e) { errs.push(e.message); } }
    throw new Error(errs[0]);
  }
  if (schema.type === 'array') { if (typeof v !== 'object') throw new Error(`${at}: нужен список`); for (const [i, x] of Object.entries(v)) check(schema.items, x, `${at}[${i}]`); return; }
  if (schema.type === 'object' || schema.properties) {
    if (typeof v !== 'object') throw new Error(`${at}: нужен объект`);
    for (const [k, x] of Object.entries(v)) {
      const p = schema.properties?.[k];
      if (p) check(p, x, `${at}.${k}`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') check(schema.additionalProperties, x, `${at}.${k}`);
      else throw new Error(`Received unknown parameter: ${at}.${k}`);
    }
    for (const r of schema.required || []) if (!(r in v)) throw new Error(`Missing required param: ${at}.${r}`);
    return;
  }
  if (typeof v === 'object') throw new Error(`${at}: не объект`);
  if (schema.type === 'integer' && !/^-?\d+$/.test(v)) throw new Error(`${at}: Invalid integer ${v}`);
  if (schema.type === 'boolean' && !/^(true|false)$/.test(v)) throw new Error(`${at}: Invalid boolean`);
  if (schema.enum && !schema.enum.includes(v)) throw new Error(`${at}: ${v} не из списка`);
  if (schema.maxLength && v.length > schema.maxLength) throw new Error(`${at}: длиннее ${schema.maxLength}`);
}

export function fakeStripe({ port, webhook, secret }) {
  const db = new Map(), idem = new Map(), calls = [];
  let down = false, number = 0;
  const id = (p) => `${p}_${randomBytes(8).toString('hex')}`;
  const put = (o) => (db.set(o.id, o), o);
  const fail = (status, message, code = 'invalid_request_error') => { throw Object.assign(new Error(message), { status, code }); };
  const get = (x) => db.get(x) || fail(404, `No such object: ${x}`, 'resource_missing');
  const settle = (inv) => { inv.amount_remaining = Math.max(0, inv.total - inv.amount_paid - inv.credited); if (inv.status === 'open' && inv.amount_remaining === 0) { inv.status = 'paid'; send('invoice.paid', inv); } return inv; };

  async function send(type, object) {
    const body = JSON.stringify({ id: id('evt'), object: 'event', type, data: { object } });
    const t = Math.floor(Date.now() / 1000);
    const sig = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
    return fetch(webhook, { method: 'POST', headers: { 'stripe-signature': `t=${t},v1=${sig}` }, body }).then((r) => r.status).catch(() => 0);
  }

  const routes = [
    ['POST', 'customers', '/v1/customers', (p) => put({ id: id('cus'), object: 'customer', email: p.email || null, name: p.name })],
    ['POST', 'payment_intents', '/v1/payment_intents', (p) => { get(p.customer); if (+p.amount < 50) fail(400, 'Amount must be at least €0.50', 'amount_too_small'); const i = id('pi'); return put({ id: i, object: 'payment_intent', amount: +p.amount, amount_received: 0, currency: p.currency, customer: p.customer, status: 'requires_payment_method', client_secret: `${i}_secret_x`, metadata: p.metadata }); }],
    ['GET', 'payment_intents/(\\w+)', null, (_, [a]) => get(a)],
    ['POST', 'payment_intents/(\\w+)/cancel', '/v1/payment_intents/{intent}/cancel', (_, [a]) => { const o = get(a); if (['succeeded', 'canceled'].includes(o.status)) fail(400, `You cannot cancel this PaymentIntent because it has a status of ${o.status}`, 'payment_intent_unexpected_state'); o.status = 'canceled'; return o; }],
    ['POST', 'payment_intents/(\\w+)/confirm', '/v1/payment_intents/{intent}/confirm', (p, [a]) => { const o = get(a); if (o.status !== 'requires_payment_method') fail(400, 'Bad status'); if (p.payment_method === 'pm_card_chargeDeclined') fail(402, 'Your card was declined.', 'card_declined'); o.status = 'succeeded'; o.amount_received = o.amount; return o; }],
    ['POST', 'payment_methods/(\\w+)/attach', '/v1/payment_methods/{payment_method}/attach', (p) => put({ id: id('pm'), object: 'payment_method', customer: get(p.customer).id })],
    ['POST', 'invoices/(\\w+)/pay', '/v1/invoices/{invoice}/pay', (p, [a]) => { const o = get(a); if (o.status !== 'open' || get(p.payment_method).customer !== o.customer) fail(400, 'Cannot pay'); put({ id: id('x'), object: 'x', extra: o.amount_remaining, customer: o.customer }); o.amount_paid += o.amount_remaining; o.amount_remaining = 0; o.status = 'paid'; return o; }],
    ['POST', 'invoices', '/v1/invoices', (p) => {
      const c = get(p.customer);
      if (p.collection_method === 'send_invoice') { if (!c.email) fail(400, 'Missing email. In order to create invoices that are sent to the customer, the customer must have a valid email.'); if (!p.due_date && !p.days_until_due) fail(400, 'due_date required'); if (+p.due_date * 1000 < Date.now()) fail(400, 'due_date must be in the future'); }
      if (p.collection_method === 'charge_automatically' && p.due_date) fail(400, 'due_date only for send_invoice');
      return put({ id: id('in'), object: 'invoice', customer: p.customer, status: 'draft', number: null, total: 0, amount_paid: 0, credited: 0, amount_remaining: 0, lines: [], payments: [], params: p, hosted_invoice_url: null, invoice_pdf: null, metadata: p.metadata });
    }],
    ['GET', 'invoices/(\\w+)', null, (_, [a]) => get(a)],
    ['POST', 'invoices/(\\w+)/add_lines', '/v1/invoices/{invoice}/add_lines', (p, [a]) => { const o = get(a); if (o.status !== 'draft') fail(400, 'Only draft'); for (const l of Object.values(p.lines)) { o.lines.push(l); o.total += +l.amount; } o.amount_remaining = o.total; return o; }],
    ['POST', 'invoices/(\\w+)/finalize', '/v1/invoices/{invoice}/finalize', (_, [a]) => { const o = get(a); if (o.status !== 'draft') fail(400, 'Already finalized'); o.status = 'open'; o.number = `TEST-${String(++number).padStart(4, '0')}`; o.hosted_invoice_url = `https://invoice.stripe.com/i/${o.id}`; o.invoice_pdf = `https://pay.stripe.com/invoice/${o.id}/pdf`; return o; }],
    ['POST', 'invoices/(\\w+)/attach_payment', '/v1/invoices/{invoice}/attach_payment', (p, [a]) => {
      const o = get(a); if (o.status !== 'open') fail(400, `Invoice is ${o.status}`);
      const x = get(p.payment_intent || p.payment_record);
      if (x.attached) fail(400, 'Payment already attached');
      if (x.object === 'payment_intent' && (x.status !== 'succeeded' || x.customer !== o.customer)) fail(400, 'Bad payment intent');
      if (x.amount > o.amount_remaining) fail(400, 'Amount exceeds remaining');
      x.attached = true; o.payments.push(x.id); o.amount_paid += x.amount; return settle(o);
    }],
    ['POST', 'invoices/(\\w+)/void', '/v1/invoices/{invoice}/void', (_, [a]) => { const o = get(a); if (o.status !== 'open' || o.payments.length) fail(400, 'You cannot void an invoice with payments'); o.status = 'void'; o.amount_remaining = 0; return o; }],
    ['POST', 'payment_records/report_payment', '/v1/payment_records/report_payment', (p) => {
      // В openapi это поле помечено необязательным, но настоящий Stripe без него отказывает (проверено 22.12.2026)
      if (!p.processor_details?.custom?.payment_reference) fail(400, 'Missing required param: processor_details.');
      return put({ id: id('pr'), object: 'payment_record', amount: +p.amount_requested.value });
    }],
    ['POST', 'credit_notes', '/v1/credit_notes', (p) => { const o = get(p.invoice); if (+p.amount > o.amount_remaining) fail(400, 'Allocate post_payment_amount'); o.credited += +p.amount; settle(o); return put({ id: id('cn'), object: 'credit_note', amount: +p.amount }); }],
    ['POST', 'refunds', '/v1/refunds', (p) => { const o = get(p.payment_intent); if (o.refunded) fail(400, 'Already refunded', 'charge_already_refunded'); o.refunded = o.amount; const c = put({ id: id('ch'), object: 'charge', payment_intent: o.id, customer: o.customer, amount_refunded: o.amount }); return put({ id: id('re'), object: 'refund', charge: c.id, amount: o.amount, status: 'succeeded' }); }],
    ['GET', 'charges', null, (_p, _a, q) => ({ object: 'list', data: [...db.values()].filter((o) => o.customer === q.get('customer') && ((o.object === 'payment_intent' && o.status === 'succeeded') || o.extra)).map((o) => { const n = o.extra || o.amount; return { object: 'charge', status: 'succeeded', amount: n, balance_transaction: { fee: Math.round(n * 0.015) + 25 } }; }) })],
    ['GET', 'charges/(\\w+)', null, (_, [a]) => get(a)],
  ];

  const server = createServer(async (req, res) => {
    const out = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    let raw = ''; for await (const c of req) raw += c;
    try {
      if (down) return out(503, { error: { type: 'api_error', message: 'Stripe down' } });
      if (!/^Bearer sk_test_/.test(req.headers.authorization || '')) fail(401, 'Invalid API Key');
      const url = new URL(req.url, 'http://x');
      const path = url.pathname.replace('/v1/', '');
      const r = routes.map((x) => [x, req.method === x[0] && path.match(new RegExp(`^${x[1]}$`))]).find(([, m]) => m);
      if (!r) fail(404, `Unrecognized request URL ${req.method} ${path}`);
      const p = nest(new URLSearchParams(raw));
      const op = spec && r[0][2] && spec.paths[r[0][2]]?.post;
      if (spec && r[0][2] && !op) fail(400, `Нет такого метода в описании Stripe: ${r[0][2]}`);
      if (op) check(Object.values(op.requestBody.content)[0].schema, p, r[0][1]);
      calls.push({ method: req.method, path, p });
      const key = req.headers['idempotency-key'];
      if (key && idem.has(key)) { const old = idem.get(key); if (old.raw !== raw) fail(400, 'Keys for idempotent requests can only be used with the same parameters', 'idempotency_error'); return out(200, old.data()); }
      const data = r[0][3](p, r[1].slice(1), url.searchParams);
      if (key) idem.set(key, { raw, data: () => data });
      out(200, data);
    } catch (e) { out(e.status || 400, { error: { type: 'invalid_request_error', code: e.code, message: e.message } }); }
  });

  return {
    calls, checked: Boolean(spec), get: (x) => db.get(x),
    listen: () => new Promise((ok) => server.listen(port, '127.0.0.1', ok)),
    close: () => server.close(),
    down: (v) => { down = v; },
    // гость ввёл карту и банк согласился
    pay: async (pi, { hook = true } = {}) => { const o = db.get(pi); if (o.status !== 'requires_payment_method') return false; o.status = 'succeeded'; o.amount_received = o.amount; return hook ? send('payment_intent.succeeded', { id: pi }) : true; },
    payInvoice: async (inv) => { const o = db.get(inv); put({ id: id('x'), object: 'x', extra: o.amount_remaining, customer: o.customer }); o.amount_paid = o.total; o.amount_remaining = 0; o.status = 'paid'; return send('invoice.paid', { id: inv }); },
    refund: async (pi, cents) => { const o = db.get(pi); const c = put({ id: id('ch'), object: 'charge', payment_intent: pi, customer: o.customer, amount_refunded: cents }); return send('charge.refunded', c); },
    send,
  };
}
