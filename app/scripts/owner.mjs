// Создать вход в кабинет или сменить пароль: npm run owner            (на своём компьютере)
//                                            npm run owner -- --prod  (на боевом сайте)
import { pbkdf2Sync, createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { wrangler } from './wrangler.mjs';

export function keyHash(login, password) {
  const key = pbkdf2Sync(password, `domiki:${login}`, 600_000, 32, 'sha256').toString('hex');
  return createHash('sha256').update(key).digest('hex');
}
export function ownerSql(login, password) {
  if (!/^[a-z0-9._@-]{3,60}$/.test(login)) throw new Error('Логин: от 3 знаков, маленькие латинские буквы, цифры, точка, @, дефис');
  if (password.length < 10) throw new Error('Пароль: не короче 10 знаков');
  return `INSERT INTO users(login, key_hash) VALUES('${login}', '${keyHash(login, password)}') ON CONFLICT(login) DO UPDATE SET key_hash = excluded.key_hash; DELETE FROM sessions;`;
}
function ask(text, hidden) {
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(text, (v) => { rl.close(); if (hidden) process.stdout.write('\n'); done(v.trim()); });
    if (hidden) rl._writeToOutput = () => {};
  });
}
export async function createOwner(prod) {
  const login = (await ask('Логин для кабинета: ')).toLowerCase();
  const password = await ask('Пароль (не видно при вводе): ', true);
  const sql = ownerSql(login, password);
  if ((await ask('Пароль ещё раз: ', true)) !== password) throw new Error('Пароли не совпали');
  const target = prod ? ['domiki', '--env', 'production', '--remote'] : ['domiki-test', '--local'];
  wrangler(['d1', 'execute', ...target, '--yes', '--command', sql], ['ignore', 'ignore', 'inherit']);
  console.log(`Готово. Вход: /kabinet/, логин ${login}`);
}
if (import.meta.filename === process.argv[1]) createOwner(process.argv.includes('--prod')).catch((e) => { console.error(e.message); process.exit(1); });
