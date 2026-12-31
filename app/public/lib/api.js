// Мостик между дизайном и сервером. Дизайну достаточно этих функций, про Stripe и базу ему знать не нужно.
//   import * as api from '/lib/api.js'
// Все суммы в центах. Ошибка: err.code (см. docs/API.md), err.message по-русски, err.quote когда есть свежий расчёт.

async function call(method, path, body) {
  const res = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error?.message || 'Ошибка сети'), data.error, { status: res.status });
  return data;
}

export const site = (lang) => call('GET', `/api/site?lang=${lang}`);
export const calendar = () => call('GET', '/api/calendar');
export const quote = (q) => call('POST', '/api/quote', q); // { house_id, from, to, adults, children }
export const waitlist = (w) => call('POST', '/api/waitlist', w); // { house_id, from, to, contact, name, lang }
export const track = (event, lang) => call('POST', '/api/event', { event, lang, referrer: document.referrer }).catch(() => {}); // visit | whatsapp | call | book_open
export const status = (token) => call('POST', `/api/bookings/${token}/check`);
export const release = (token) => call('POST', `/api/bookings/${token}/release`);

// Бронь. Вернёт mode 'card' (дальше openCard) или 'request' (карты не работают, ушла заявка).
// Прошлую незаконченную попытку этого же гостя отпускает сама.
const KEY = 'domiki_booking';
const remember = (t) => { try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY); } catch {} };
export const pending = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
export async function book(data) {
  const r = await call('POST', '/api/bookings', { ...data, replaces: pending() || undefined }).catch((e) => {
    if (e.code === 'not_found') { remember(null); return call('POST', '/api/bookings', data); }
    throw e;
  });
  remember(r.mode === 'card' ? r.token : null);
  return r;
}

let script;
const loadStripe = () => (script ||= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = 'https://js.stripe.com/endive/stripe.js';
  s.onload = () => ok(window.Stripe);
  s.onerror = () => { script = null; no(new Error('Не загрузилась форма оплаты')); };
  document.head.append(s);
}));

// Форма карты прямо в элементе box. appearance: оформление под дизайн, см. docs.stripe.com/elements/appearance-api
export async function openCard(box, booking, { lang = 'de', appearance } = {}) {
  const Stripe = await loadStripe();
  const stripe = Stripe(booking.publishable_key);
  const elements = stripe.elements({ clientSecret: booking.client_secret, locale: lang === 'uk' ? 'auto' : lang, appearance });
  const card = elements.create('payment');
  card.mount(box);
  return {
    close: () => card.destroy(),
    async pay() {
      const { error } = await stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: location.href.split('?')[0] } });
      if (error) throw Object.assign(new Error(error.message), { code: error.code });
      return finish(booking.token);
    },
  };
}

// Дождаться подтверждения от сервера. Вызывать и при загрузке страницы, если pending() не пуст:
// банк мог увести гостя на свою страницу и вернуть обратно.
export async function finish(token) {
  for (let i = 0; i < 10; i++) {
    const b = await status(token);
    if (b.status !== 'hold') { remember(null); return b; }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return status(token);
}

/* ---------- кабинет ---------- */
export const admin = (method, path, body) => call(method, `/api/admin/${path}`, body);
// Пароль не уходит из браузера: на сервер летит ключ, посчитанный из него. Работает только по https или на localhost.
export async function login(name, password) {
  const id = name.trim().toLowerCase();
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`domiki:${id}`), iterations: 600_000 }, base, 256);
  const key = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return admin('POST', 'login', { login: id, key });
}
