// Создать вход в кабинет или сменить пароль:
//   npm run owner            на своём компьютере: запишет в базу
//   npm run owner -- --prod  для боевого сайта: напечатает строку для переменной OWNER в Netlify
import { pbkdf2Sync, createHash } from 'node:crypto';
import { createInterface } from 'node:readline';

export function keyHash(login, password) {
  const key = pbkdf2Sync(password, `domiki:${login}`, 600_000, 32, 'sha256').toString('hex');
  return createHash('sha256').update(key).digest('hex');
}
export function check(login, password) {
  if (!/^[a-z0-9._@-]{3,60}$/.test(login)) throw new Error('Логин: от 3 знаков, маленькие латинские буквы, цифры, точка, @, дефис');
  if (password.length < 10) throw new Error('Пароль: не короче 10 знаков');
}
export function ownerSql(login, password) {
  check(login, password);
  return `INSERT INTO users(login, key_hash) VALUES('${login}', '${keyHash(login, password)}') ON CONFLICT(login) DO UPDATE SET key_hash = excluded.key_hash; DELETE FROM sessions;`;
}
export const ownerVar = (login, password) => { check(login, password); return `${login}:${keyHash(login, password)}`; };

function ask(text, hidden) {
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(text, (v) => { rl.close(); if (hidden) process.stdout.write('\n'); done(v.trim()); });
    if (hidden) rl._writeToOutput = () => {};
  });
}

/** На своём компьютере: db — это dev.db из scripts/dev.mjs. Для боевого сайта db не нужен. */
export async function createOwner(db, prod = false) {
  const login = (await ask('Логин для кабинета: ')).toLowerCase();
  const password = await ask('Пароль (не видно при вводе): ', true);
  if ((await ask('Пароль ещё раз: ', true)) !== password) throw new Error('Пароли не совпали');
  if (prod) {
    console.log('\nВ Netlify: Project configuration, Environment variables, добавьте переменную\n');
    console.log(`OWNER=${ownerVar(login, password)}\n`);
    console.log('Потом ещё раз npm run deploy: новые переменные сайт видит только после публикации.');
    return;
  }
  await db.exec(ownerSql(login, password));
  console.log(`Готово. Вход: /kabinet/, логин ${login}`);
}

if (import.meta.filename === process.argv[1]) {
  const prod = process.argv.includes('--prod');
  if (prod) createOwner(null, true).catch((e) => { console.error(e.message); process.exit(1); });
  else {
    const { NetlifyDev } = await import('@netlify/dev');
    const dev = new NetlifyDev({ projectRoot: new URL('..', import.meta.url).pathname });
    await dev.start();
    await dev.db.applyMigrations('netlify/database/migrations');
    await createOwner(dev.db).catch((e) => { console.error(e.message); process.exitCode = 1; });
    await dev.stop();
    process.exit(process.exitCode ?? 0);
  }
}
