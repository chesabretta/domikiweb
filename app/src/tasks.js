// Работа по расписанию, раз в пять минут. Каждое письмо защищено ключом, поэтому повторный запуск безопасен.
import { addDays, mondayOf, parisNow } from './lib.js';
import { getSettings, houseName } from './content.js';
import { finishConfirmed, syncInvoice, getBooking } from './invoices.js';
import { releaseExpired } from './bookings.js';
import { sendCodes } from './codes.js';
import { day, describe, guestMail, mailContext, money, ownerMail, put, sendQueue } from './mail.js';

const NOT_YET = (kind) => `NOT EXISTS (SELECT 1 FROM emails e WHERE e.dedupe_key = '${kind}:' || b.id)`;

// override: { today, minutes }, только для проверки при разработке
export async function runTasks(env, override) {
  const { today, minutes } = override || parisNow();
  const report = { today, released: await releaseExpired(env, 5), synced: 0, sent: 0 };

  // Счета, которые не получилось выписать сразу
  const { results: pending } = await env.DB.prepare('SELECT id, status FROM bookings WHERE needs_sync = 1 AND sync_after <= ? ORDER BY sync_after LIMIT 3').bind(Date.now()).all();
  for (const p of pending) {
    if (p.status === 'confirmed') await finishConfirmed(env, p.id); else await syncInvoice(env, p.id);
    if (!(await getBooking(env, p.id)).needs_sync) report.synced++;
  }

  // Напоминания: с восьми утра по Парижу
  if (minutes >= 8 * 60) await reminders(env, today);
  await sendCodes(env, null, { today, minutes }); // это письмо привязано к часу заезда, а не к утру
  report.sent = await sendQueue(env);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rate WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
  ]);
  return report;
}

async function reminders(env, today) {
  const { terms } = await getSettings(env);
  const find = (where, ...args) => env.DB.prepare(`SELECT b.* FROM bookings b WHERE b.status = 'confirmed' AND ${where} LIMIT 10`).bind(...args);
  const [noFirst, tellGuest, second, late, soon, after] = (await env.DB.batch([
    // третий день без первой половины: сначала хозяйке, проверить банк
    find(`b.first_paid_at IS NULL AND b.confirmed_on <= ? AND b.date_to > ? AND ${NOT_YET('owner_first')}`, addDays(today, -terms.first_reminder_days), today),
    // и только потом гостю, если отметки так и нет
    find(`b.first_paid_at IS NULL AND b.email <> '' AND b.confirmed_on <= ? AND b.date_to > ? AND ${NOT_YET('remind_first')} AND NOT ${NOT_YET('owner_first')}`, addDays(today, -terms.guest_reminder_days), today),
    // вторая половина за две недели; кто бронировал позже, узнал срок из подтверждения
    find(`b.second_paid_at IS NULL AND b.second_cents > 0 AND b.email <> '' AND b.date_from >= ? AND b.date_from <= ? AND b.second_due < b.date_from AND ${NOT_YET('remind_second')}`, today, addDays(today, terms.second_reminder_days)),
    // срок второй половины прошёл
    find(`b.second_paid_at IS NULL AND b.second_cents > 0 AND b.second_due < ? AND b.date_to > ? AND ${NOT_YET('owner_second')}`, today, today),
    find(`b.email <> '' AND b.date_from >= ? AND b.date_from <= ? AND ${NOT_YET('arrival')}`, today, addDays(today, terms.info_days)),
    find(`b.email <> '' AND b.date_to < ? AND b.date_to >= ? AND ${NOT_YET('review')}`, today, addDays(today, -7)),
  ])).map((r) => r.results);

  const monday = mondayOf(today);
  const digestDone = await env.DB.prepare('SELECT 1 FROM emails WHERE dedupe_key = ?').bind(`digest:${monday}`).first();
  if (digestDone && ![noFirst, tellGuest, second, late, soon, after].some((x) => x.length)) return;

  const m = await mailContext(env);
  const list = [
    ...noFirst.map((b) => ownerMail(env, m, { key: `owner_first:${b.id}`, booking: b.id, kind: 'owner_unpaid', subject: `Проверьте банк: ${b.name}, ${money(b.first_cents)}`, body: `${describe(m, b)}\n\n${b.second_cents ? 'Первая половина' : 'Оплата'} ещё не отмечена. Если деньги пришли, отметьте это в кабинете. Если нет, через пару дней гость получит напоминание.` })),
    ...tellGuest.map((b) => guestMail(env, m, b, 'remind_first')),
    ...second.map((b) => guestMail(env, m, b, 'remind_second')),
    ...late.map((b) => ownerMail(env, m, { key: `owner_second:${b.id}`, booking: b.id, kind: 'owner_unpaid', subject: `Нет второй половины: ${b.name}, ${money(b.second_cents)}`, body: `${describe(m, b)}\n\nСрок второй половины был ${day(b.second_due)}. Если деньги пришли, отметьте это в кабинете.` })),
    ...soon.map((b) => guestMail(env, m, b, 'arrival')),
    ...after.map((b) => guestMail(env, m, b, 'review')),
  ];
  if (!digestDone) list.push(await digest(env, m, today, monday));
  await put(env, list);
}

async function digest(env, m, today, monday) {
  const [come, owe, wait] = (await env.DB.batch([
    env.DB.prepare("SELECT * FROM bookings WHERE status = 'confirmed' AND date_from >= ? AND date_from <= ? ORDER BY date_from").bind(today, addDays(today, 7)),
    env.DB.prepare("SELECT * FROM bookings WHERE status = 'confirmed' AND date_to > ? AND (first_paid_at IS NULL OR (second_paid_at IS NULL AND second_cents > 0)) ORDER BY date_from LIMIT 50").bind(today),
    env.DB.prepare("SELECT * FROM bookings WHERE status = 'request' ORDER BY date_from LIMIT 50"),
  ])).map((r) => r.results);
  const line = (b) => `${day(b.date_from)}: ${b.name}, ${houseName(m.texts, b.house_id, 'ru')}`;
  const debt = (b) => money((b.first_paid_at ? 0 : b.first_cents) + (b.second_paid_at ? 0 : b.second_cents));
  const body = [
    'Приезжают в ближайшие 7 дней:', ...(come.length ? come.map(line) : ['никто']), '',
    'Ещё не доплатили:', ...(owe.length ? owe.map((b) => `${line(b)}, осталось ${debt(b)}`) : ['все оплатили']),
    ...(wait.length ? ['', 'Заявки ждут вашего решения:', ...wait.map(line)] : []),
  ].join('\n');
  return ownerMail(env, m, { key: `digest:${monday}`, kind: 'owner_digest', subject: `Неделя с ${day(monday)}`, body });
}
