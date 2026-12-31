// Тонкий клиент Stripe: никаких библиотек, только fetch.
// Ключи берутся из секретов. Поменяли секреты, и сайт работает с другим аккаунтом.

const VERSION = '2026-09-30.endive';

export class StripeError extends Error {
  constructor(status, body) {
    super(body?.message || `Stripe ответил ${status}`);
    this.status = status;
    this.code = body?.code || body?.type || 'stripe_error';
  }
}

export const stripeReady = (env) => Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PUBLISHABLE_KEY);
export const isLive = (env) => (/^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY || '') ? 1 : 0);

// { a: { b: [1] } } -> a[b][0]=1
export function form(params, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

// idem: ключ повтора. Если сеть моргнула и мы послали запрос дважды, Stripe выполнит его один раз.
export async function stripe(env, method, path, params = {}, idem) {
  const body = form(params);
  const base = env.STRIPE_API_BASE || 'https://api.stripe.com';
  const url = method === 'GET' && [...body].length ? `${base}/v1/${path}?${body}` : `${base}/v1/${path}`;
  const headers = { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'stripe-version': VERSION };
  if (method === 'POST') headers['content-type'] = 'application/x-www-form-urlencoded';
  if (idem) headers['idempotency-key'] = idem;
  const res = await fetch(url, { method, headers, body: method === 'POST' ? body.toString() : undefined, signal: AbortSignal.timeout(15_000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new StripeError(res.status, data.error);
  return data;
}

// Проверка подписи: без неё кто угодно мог бы прислать «оплачено».
export async function verifyWebhook(secret, header, raw, now = Date.now()) {
  if (!secret || !header) return false;
  const parts = header.split(',').map((x) => x.split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const data = new TextEncoder().encode(`${t}.${raw}`);
  for (const s of sigs) {
    if (!/^[0-9a-f]{64}$/.test(s)) continue;
    const bytes = Uint8Array.from(s.match(/../g), (h) => parseInt(h, 16));
    if (await crypto.subtle.verify('HMAC', key, bytes, data)) return true;
  }
  return false;
}
