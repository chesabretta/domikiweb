// Мелкие помощники: ответы, ошибки, даты, проверки ввода.
import { clientIp } from './platform.js';

export const LANGS = ['de', 'ru', 'uk', 'fr'];

export class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
export const bad = (code, message, extra) => new ApiError(400, code, message, extra);

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  });

export async function readJson(req, max = 200_000) {
  const text = await req.text();
  if (text.length > max) throw bad('too_large', 'Слишком много данных');
  try {
    const v = JSON.parse(text || '{}');
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch {}
  throw bad('bad_json', 'Нужен JSON-объект');
}

/* ---------- даты ---------- */
const DAY = 86_400_000;
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toIso(Date.parse(s + 'T00:00:00Z')) === s;
const toIso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : '');
export const addDays = (d, n) => toIso(Date.parse(d + 'T00:00:00Z') + n * DAY);
export const diffDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
// Ночи от заезда до выезда: в день выезда ночь уже свободна
export function nightsBetween(from, to) {
  const out = [];
  for (let d = from; d < to; d = addDays(d, 1)) out.push(d);
  return out;
}
const paris = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function parisNow(ms = Date.now()) {
  const p = Object.fromEntries(paris.formatToParts(ms).map((x) => [x.type, x.value]));
  return { today: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const toMinutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
export const mondayOf = (d) => addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7));

/* ---------- проверка ввода ---------- */
export function str(v, field, { max = 200, required = false } = {}) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s && required) throw bad('required', `Заполните поле: ${field}`, { field });
  if (s.length > max) throw bad('too_long', `Слишком длинно: ${field}`, { field });
  return s;
}
export function int(v, field, { min = 0, max = 1_000_000_000 } = {}) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (!Number.isInteger(n) || n < min || n > max) throw bad('bad_number', `Неверное число: ${field}`, { field });
  return n;
}
export function email(v, { required = false } = {}) {
  const s = str(v, 'email', { max: 254, required });
  if (s && !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/.test(s)) throw bad('bad_email', 'Проверьте адрес почты', { field: 'email' });
  return s;
}
export function range(from, to, { today = null, max = 60 } = {}) {
  if (!isDate(from) || !isDate(to)) throw bad('bad_dates', 'Укажите даты заезда и выезда');
  if (to <= from) throw bad('bad_dates', 'Выезд должен быть позже заезда');
  if (diffDays(from, to) > max) throw bad('too_long_stay', `Не больше ${max} ночей подряд`);
  if (today && from < today) throw bad('past_dates', 'Эта дата уже прошла');
}
export const lang = (v) => (LANGS.includes(v) ? v : 'de');

/* ---------- крипто и лимиты ---------- */
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export const randomToken = (n = 24) => hex(crypto.getRandomValues(new Uint8Array(n)).buffer);
export function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Не больше limit раз за seconds секунд с одного адреса. Сам адрес не храним, только отпечаток на время окна.
export async function limit(env, req, name, max, seconds) {
  const ip = clientIp(req);
  const slot = Math.floor(Date.now() / (seconds * 1000));
  const key = (await sha256(`${name}|${ip}|${slot}`)).slice(0, 32);
  const row = await env.DB.prepare('INSERT INTO rate(key, n, expires_at) VALUES(?, 1, ?) ON CONFLICT(key) DO UPDATE SET n = rate.n + 1 RETURNING rate.n')
    .bind(key, Date.now() + seconds * 1000).first();
  if (row.n > (env.DEV === '1' ? max * 100 : max)) throw new ApiError(429, 'too_many', 'Слишком много попыток, подождите немного');
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const siteUrl = (env, req) => (env.SITE_URL || (req ? new URL(req.url).origin : 'http://localhost:8787')).replace(/\/$/, '');
