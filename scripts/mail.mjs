// npm run mail: отправить одно пробное письмо и сказать, что не так, если не ушло.
import { existsSync, readFileSync } from 'node:fs';

const say = (s, code = 0) => { console.log(s); process.exit(code); };
if (!existsSync('.dev.vars')) say('Нет файла .dev.vars: сначала npm run setup', 1);
const vars = Object.fromEntries(readFileSync('.dev.vars', 'utf8').split(/\r?\n/).map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*"?([^"#]*?)"?\s*$/)).filter(Boolean).map((m) => [m[1], m[2]]));
if (!vars.RESEND_API_KEY) say('В .dev.vars пусто после RESEND_API_KEY=. Нужен ключ re_... с resend.com/api-keys.', 1);
if (!vars.MAIL_TEST_TO) say('В .dev.vars пусто после MAIL_TEST_TO=. Нужна почта, на которую зарегистрирован аккаунт Resend.', 1);
const res = await fetch(`${vars.RESEND_API_BASE || 'https://api.resend.com'}/emails`, {
  method: 'POST', headers: { authorization: `Bearer ${vars.RESEND_API_KEY}`, 'content-type': 'application/json' },
  body: JSON.stringify({ from: vars.MAIL_FROM || 'Domiki <onboarding@resend.dev>', to: [vars.MAIL_TEST_TO], subject: 'Проверка почты: домики', text: 'Это пробное письмо. Почта подключена правильно.' }),
}).catch((e) => say(`Нет связи с Resend: ${e.message}`, 1));
if (res.ok) say(`Resend принял письмо. Ящик: ${vars.MAIL_TEST_TO}, папку «Спам» тоже стоит проверить.\nПосле правки .dev.vars нужно перезапустить npm run dev.`);
const text = (await res.json().catch(() => ({}))).message || '';
const why = res.status === 401 || /api key/i.test(text) ? 'Ключ неверный или удалён, новый создаётся на resend.com/api-keys.' : res.status === 403 ? 'Без своего домена Resend шлёт только на почту своего аккаунта: в MAIL_TEST_TO должна стоять именно она.' : 'Описание ошибок: resend.com/docs/api-reference/errors';
say(`Не ушло (${res.status}): ${text}\n${why}`, 1);
