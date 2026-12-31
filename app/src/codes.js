// Письмо с кодами шлагбаума и ключного бокса: за несколько часов до заезда, а если бронь подтвердили позже, то сразу.
// Пока нет хотя бы одного кода, письмо не уходит, а хозяйка заранее получает предупреждение.
import { addDays, diffDays, parisNow, toMinutes } from './lib.js';
import { codesFor, day, describe, guestMail, mailContext, ownerMail, put } from './mail.js';

export async function sendCodes(env, onlyId = null, { today, minutes } = parisNow()) {
  const { results } = await env.DB.prepare(`SELECT b.* FROM bookings b WHERE b.status = 'confirmed' AND b.email <> '' AND b.date_from >= ? AND b.date_from <= ? AND b.date_to > ?
    AND NOT EXISTS (SELECT 1 FROM emails e WHERE e.dedupe_key = 'code:' || b.id) ${onlyId ? 'AND b.id = ?' : ''} ORDER BY b.date_from LIMIT 20`)
    .bind(addDays(today, -1), addDays(today, 3), today, ...(onlyId ? [onlyId] : [])).all();
  if (!results.length) return;
  const m = await mailContext(env);
  const { terms } = m.settings;
  await put(env, results.map((b) => {
    const { gate, box } = codesFor(m, b);
    if (!gate || !box) {
      const missing = [!gate && 'шлагбаума', !box && 'ключного бокса'].filter(Boolean).join(' и ');
      return ownerMail(env, m, { key: `owner_code:${b.id}`, booking: b.id, kind: 'owner_problem', subject: `Нет кода ${missing}: ${b.name}, ${day(b.date_from)}`, body: `${describe(m, b)}\n\nГость должен получить коды за ${terms.code_hours} ч до заезда, но не указан код ${missing}. Впишите его в кабинете: Настройки, «Коды для гостей». Письмо уйдёт само.` });
    }
    const left = diffDays(today, b.date_from) * 1440 + toMinutes(terms.checkin_time) - minutes; // минут до заезда
    return left <= terms.code_hours * 60 ? guestMail(env, m, b, 'code') : null;
  }));
}
