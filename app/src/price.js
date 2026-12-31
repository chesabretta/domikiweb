// Расчёт цены. Чистые функции без базы: одни и те же цифры видит гость, счёт и кабинет.
import { diffDays, nightsBetween } from './lib.js';

// Какая строка сезона действует на эту ночь. Если строк несколько, берём самую короткую:
// так «выходные 1-3 мая» перекрывают «весь май».
export function seasonFor(seasons, night) {
  let best = null;
  for (const s of seasons) {
    if (night < s.date_from || night > s.date_to) continue;
    const len = diffDays(s.date_from, s.date_to);
    if (!best || len < best.len || (len === best.len && s.id > best.s.id)) best = { s, len };
  }
  return best?.s ?? null;
}

/**
 * Возвращает { ok, problem, nights, min_nights, lines, on_arrival, included, total, first, second }
 * problem: 'closed_season' | 'min_nights' | 'too_many_guests' | null
 */
export function quote({ house, seasons, rates, from, to, adults, children, full = false }) {
  const nights = nightsBetween(from, to);
  const n = nights.length;
  const base = { ok: false, problem: null, nights: n, min_nights: 1, lines: [], on_arrival: [], included: [], total: 0, first: 0, second: 0 };

  if (adults + children > house.beds) return { ...base, problem: 'too_many_guests', max_guests: house.beds };

  // ночи одной цены собираем в одну строку расчёта
  const byPrice = new Map();
  for (const night of nights) {
    const s = seasonFor(seasons, night);
    if (!s) return { ...base, problem: 'closed_season' };
    byPrice.set(s.price_cents, (byPrice.get(s.price_cents) || 0) + 1);
  }
  const min = seasonFor(seasons, from).min_nights;

  const lines = [];
  const add = (code, qty, unit) => { if (qty * unit > 0) lines.push({ code, qty, unit, amount: qty * unit }); };
  for (const [price, count] of byPrice) add('night', count, price);

  // Взрослые занимают включённые места первыми, дети после них
  const extraAdults = Math.max(0, adults - rates.included_guests);
  const extraKids = Math.max(0, children - Math.max(0, rates.included_guests - adults));
  add('extra_adult', extraAdults * n, rates.extra_adult);
  add('extra_child', extraKids * n, rates.extra_child);

  const included = [];
  const on_arrival = [];
  if (rates.cleaning_mode === 'extra') add('cleaning', 1, rates.cleaning);
  else included.push('cleaning');
  if (rates.tax_mode === 'owner') add('tax', adults * n, rates.tax_adult);
  else if (rates.tax_mode === 'camping' && rates.tax_adult > 0) on_arrival.push({ code: 'tax', amount: adults * n * rates.tax_adult });
  if (rates.deposit_mode === 'booking') add('deposit', 1, rates.deposit);
  else if (rates.deposit_mode === 'arrival' && rates.deposit > 0) on_arrival.push({ code: 'deposit', amount: rates.deposit });

  const total = lines.reduce((s, l) => s + l.amount, 0);
  // full: до заезда меньше двух недель, вся сумма одним платежом
  const first = full ? total : Math.round((total * rates.prepay_percent) / 100);
  return { ...base, ok: n >= min, problem: n >= min ? null : 'min_nights', min_nights: min, lines, on_arrival, included, total, first, second: total - first };
}
