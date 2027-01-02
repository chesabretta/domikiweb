// Сайт на своём компьютере: http://localhost:8787, кабинет /kabinet/
// Поднимает всё, что есть на Netlify: функции, базу, хранилище фото, статику.
// Расписание на боевом сайте ходит раз в пять минут, здесь дёргаем его раз в минуту,
// пока открыт этот терминал: письма и напоминания уходят так же, как там.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { NetlifyDev } from '@netlify/dev';
import { runTasks } from '../src/tasks.js';
import { makeEnv } from '../src/platform.js';
import { connect } from '../src/db.js';
import { createOwner } from './owner.mjs';

const PORT = Number(process.env.PORT) || 8787;
const root = new URL('..', import.meta.url).pathname;

// Ключи берём только из .env: местный сайт с боевым ничем не связан.
// Функциям его читает сама среда Netlify, а здесь он нужен расписанию.
if (existsSync(`${root}.env`)) {
  for (const line of readFileSync(`${root}.env`, 'utf8').split('\n')) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (m && m[2].trim()) process.env[m[1]] ??= m[2].trim();
  }
}
process.env.DEV ??= '1';

const dev = new NetlifyDev({ projectRoot: root });
await dev.start();

// База всегда подходит к коду
await dev.db?.applyMigrations('netlify/database/migrations');

// Первый запуск: три домика для примера и вход в кабинет
const { rows } = await dev.db.query('SELECT COUNT(*)::int AS n FROM houses');
if (!rows[0].n) {
  await dev.db.exec(readFileSync(`${root}seed/demo.sql`, 'utf8'));
  console.log('Создал три домика для примера. Данные в seed/demo.sql выдуманы, на боевой сайт их не загружать.');
  if (process.stdin.isTTY) await createOwner(dev.db);
  else console.log('Вход в кабинет пока не создан. Создайте его командой: npm run owner');
}

const server = createServer(async (req, res) => {
  const url = `http://localhost:${PORT}${req.url}`;
  // Тело читаем целиком: иначе двоичные файлы (фото) портятся по дороге
  const chunks = [];
  if (req.method !== 'GET' && req.method !== 'HEAD') for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const out = await dev.handle(new Request(url, { method: req.method, headers: req.headers, body }));
  if (!out) { res.writeHead(404); return res.end('Нет такой страницы'); }
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(out.body ? Buffer.from(await out.arrayBuffer()) : null);
});
server.listen(PORT, () => console.log(`Сайт: http://localhost:${PORT}  ·  кабинет: http://localhost:${PORT}/kabinet/`));

// Расписание: раз в минуту, чтобы на своём компьютере не ждать пять
connect();
const timer = setInterval(() => runTasks(makeEnv()).catch((e) => console.error('расписание:', e.message)), Number(process.env.TICK_MS) || 60_000);

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    clearInterval(timer);
    server.close();
    await dev.stop();
    process.exit(0);
  });
}
