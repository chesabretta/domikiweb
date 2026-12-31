// Первый запуск на своём компьютере: база, данные для примера, вход в кабинет.
import { copyFileSync, existsSync } from 'node:fs';
import { createOwner } from './owner.mjs';
import { wrangler as run } from './wrangler.mjs';

const wrangler = (...a) => run(a);
if (!existsSync('.dev.vars')) { copyFileSync('.dev.vars.example', '.dev.vars'); console.log('Создан файл .dev.vars: впишите туда тестовые ключи Stripe'); }
wrangler('d1', 'migrations', 'apply', 'domiki-test', '--local');
const count = (t) => JSON.parse(wrangler('d1', 'execute', 'domiki-test', '--local', '--json', '--command', `SELECT COUNT(*) AS n FROM ${t}`))[0].results[0].n;
if (!count('houses')) { wrangler('d1', 'execute', 'domiki-test', '--local', '--yes', '--file', 'seed/demo.sql'); console.log('Загружены три домика для примера'); }
if (!count('users')) await createOwner(false);
console.log('\nТеперь: npm run dev, потом откройте http://localhost:8787');
