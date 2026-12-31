// Письма: собрать текст, положить в очередь, отправить через Resend.
import { diffDays, escapeHtml, lang as okLang, parisNow, siteUrl } from './lib.js';
import { MAIL } from './defaults.js';
import { getSettings, getTexts, houseName, pick } from './content.js';

const LOCALE = { de: 'de-DE', ru: 'ru-RU', uk: 'uk-UA', fr: 'fr-FR' };
export const money = (cents, l = 'ru') => new Intl.NumberFormat(LOCALE[l], { style: 'currency', currency: 'EUR' }).format(cents / 100);
export const day = (d, l = 'ru') => new Intl.DateTimeFormat(LOCALE[l], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));

export function fill(tpl, vars) {
  return tpl
    .replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, k, body) => (vars[k] ? body : ''))
    .replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Всё нужное для писем одним чтением, чтобы не дёргать базу на каждое письмо
export async function mailContext(env) {
  const [settings, texts, houses] = await Promise.all([getSettings(env), getTexts(env), env.DB.prepare('SELECT id, door_code FROM houses').all()]);
  return { settings, texts, codes: Object.fromEntries(houses.results.map((h) => [h.id, h.door_code])) };
}

export const describe = (m, b) => [
  `${houseName(m.texts, b.house_id, 'ru')}: ${day(b.date_from)} - ${day(b.date_to)}, ночей: ${diffDays(b.date_from, b.date_to)}`,
  `Гость: ${b.name}, взрослых ${b.adults}, детей ${b.children}`,
  [b.phone, b.email, b.address].filter(Boolean).join(', '),
  `Сумма: ${money(b.total_cents)}, ${b.second_cents ? `половины: ${money(b.first_cents)} и ${money(b.second_cents)}` : 'одним платежом'}`,
  b.comment && `Комментарий: ${b.comment}`,
].filter(Boolean).join('\n');

// Код шлагбаума общий, код ключного бокса свой у домика (или отдельный у брони)
export const codesFor = (ctx, b) => ({ gate: ctx.settings.codes.gate_code, box: b.door_code || ctx.codes[b.house_id] || '' });

export function guestVars(env, ctx, b, kind) {
  const l = okLang(b.lang);
  const { contact, business } = ctx.settings;
  const t = (k) => pick(ctx.texts, k, l);
  const open = b.status === 'confirmed';
  const full = !b.second_cents;
  const codes = kind === 'code' ? codesFor(ctx, b) : { gate: '', box: '' }; // в других письмах коды не подставятся, даже если их туда вписать
  const unpaid = open && (!b.first_paid_at || (!full && !b.second_paid_at));
  return {
    name: b.name, house: houseName(ctx.texts, b.house_id, l), from: day(b.date_from, l), to: day(b.date_to, l),
    total: money(b.total_cents, l), first: money(b.first_cents, l), second: money(b.second_cents, l),
    second_due: b.second_due ? day(b.second_due, l) : '',
    first_paid: !full && Boolean(b.first_paid_at), first_open: !full && open && !b.first_paid_at && b.first_cents > 0,
    full_paid: full && Boolean(b.first_paid_at), full_open: full && open && !b.first_paid_at && b.first_cents > 0,
    second_open: open && !b.second_paid_at && b.second_cents > 0, paid_any: Boolean(b.first_paid_at || b.second_paid_at),
    invoice_url: b.invoice_url || '', invoice_pdf: b.invoice_pdf || '',
    iban: unpaid ? business.iban : '', bic: business.bic, holder: business.holder || business.name,
    reference: b.invoice_number || `${b.name}, ${b.date_from}`,
    checkin: ctx.settings.terms.checkin_time, checkout: ctx.settings.terms.checkout_time,
    gate: codes.gate, box: codes.box, code: codes.box, codes_later: parisNow().today < b.date_from,
    address: t('way.address'), car: t('way.car'), train: t('way.train'), bring: t('info.bring'),
    phone: contact.phone, site: `${siteUrl(env)}/${l}/`,
  };
}

const INSERT = `INSERT INTO emails(dedupe_key, booking_id, kind, recipient, subject, body, status, error, created_at)
  VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(dedupe_key) DO NOTHING`;
function row(env, { key, booking, kind, to, subject, body }) {
  // Без ключа письма не копим в очереди: иначе при подключении почты гостям улетит всё старое разом
  const ready = Boolean(env.RESEND_API_KEY);
  return env.DB.prepare(INSERT).bind(key, booking ?? null, kind, to, subject.replace(/[\r\n]+/g, ' ').slice(0, 200), body,
    ready ? 'queued' : 'not_sent', ready ? null : 'Почта не подключена: нет RESEND_API_KEY', Date.now());
}

// В письме с кодами обязаны быть оба кода, иначе гость не попадёт в домик
export const hasBothCodes = (tpl) => tpl.includes('{{gate}}') && /\{\{(box|code)\}\}/.test(tpl);

export function guestMail(env, ctx, b, kind, key = `${kind}:${b.id}`) {
  if (!b.email) return null; // без почты автоматические письма не идут
  const l = okLang(b.lang);
  const vars = guestVars(env, ctx, b, kind);
  const custom = ctx.texts;
  const [subject, body] = MAIL[kind][l];
  const own = custom[`mail.${kind}.body`]?.[l];
  const sign = [pick(custom, 'site.title', l), ctx.settings.contact.phone].filter(Boolean).join('\n');
  return row(env, {
    key, booking: b.id, kind, to: b.email,
    subject: fill(custom[`mail.${kind}.subject`]?.[l] || subject, vars),
    body: fill(own && (kind !== 'code' || hasBothCodes(own)) ? own : body, vars) + (sign ? `\n\n${sign}` : ''),
  });
}
export function ownerMail(env, ctx, { key, booking, kind, subject, body }) {
  const to = ctx.settings.notify.owner_email || ctx.settings.contact.email;
  if (!to) return null;
  return row(env, { key, booking, kind, to, subject, body: `${body}\n\nКабинет: ${siteUrl(env)}/kabinet/` });
}
export async function put(env, statements) {
  const list = statements.filter(Boolean);
  if (list.length) await env.DB.batch(list);
}

const toHtml = (text) =>
  `<div style="font:16px/1.55 Arial,sans-serif;color:#222;max-width:560px">${escapeHtml(text)
    .replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`)
    .replace(/\n/g, '<br>')}</div>`;

// Забираем письма пачкой и помечаем: два одновременных запуска не отправят одно и то же
export async function sendQueue(env, max = 15) {
  if (!env.RESEND_API_KEY) return 0;
  const now = Date.now();
  const { results } = await env.DB.prepare(`UPDATE emails SET status = 'sending', locked_at = ?1, attempts = attempts + 1
    WHERE id IN (SELECT id FROM emails WHERE status = 'queued' OR (status = 'sending' AND locked_at < ?1::bigint - 600000) ORDER BY id LIMIT ?2) RETURNING *`)
    .bind(now, max).all();
  if (!results.length) return 0;
  const { contact } = await getSettings(env);
  const done = [];
  for (const m of results) {
    let status = 'sent', error = null;
    try {
      const res = await fetch(`${env.RESEND_API_BASE || 'https://api.resend.com'}/emails`, {
        method: 'POST',
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json', 'idempotency-key': `domiki-${m.created_at}-${m.id}` },
        body: JSON.stringify({
          from: env.MAIL_FROM || 'Domiki <onboarding@resend.dev>',
          to: [env.MAIL_TEST_TO || m.recipient], // на тестах все письма идут на один адрес
          subject: env.MAIL_TEST_TO ? `[${m.recipient}] ${m.subject}` : m.subject,
          text: m.body, html: toHtml(m.body),
          ...(contact.email ? { reply_to: contact.email } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        error = `${res.status}: ${(await res.text()).slice(0, 300)}`;
        status = (res.status === 429 || res.status >= 500) && m.attempts < 8 ? 'queued' : 'failed';
      }
    } catch (e) {
      error = String(e.message).slice(0, 300);
      status = m.attempts < 8 ? 'queued' : 'failed';
    }
    done.push(env.DB.prepare('UPDATE emails SET status = ?, error = ?, sent_at = ? WHERE id = ?').bind(status, error, status === 'sent' ? Date.now() : null, m.id));
  }
  await env.DB.batch(done);
  return results.length;
}
