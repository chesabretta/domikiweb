// База. Снаружи выглядит так же, как раньше: prepare(...).bind(...).all() / .first() / .run() и batch([...]).
// Внутри Postgres от Netlify. Перевод делается здесь, чтобы остальной код про базу ничего не знал.
//
//   const { results } = await env.DB.prepare('SELECT * FROM houses WHERE id = ?').bind(1).all();
//   const row = await env.DB.prepare('... RETURNING id').bind(x).first();
//   const [a, b] = await env.DB.batch([ ... ]);   // одной транзакцией: не прошло одно — не прошло ничего
//
// Что отличается от SQLite и о чём надо помнить, когда пишете запрос:
//   - списки передаются массивом: `night = ANY($1::text[])`, а не json_each;
//   - у ON CONFLICT DO UPDATE обязательно указывать поля;
//   - INSERT OR IGNORE пишется как ON CONFLICT DO NOTHING.

import { getDatabase } from '@netlify/database';
import pg from 'pg';

// Большие целые Postgres отдаёт строками, а у нас это миллисекунды и центы: возвращаем числа
pg.types.setTypeParser(20, Number); // int8
pg.types.setTypeParser(1700, Number); // numeric

let pool;
// Местная среда Netlify держит одну сессию Postgres на все соединения: сорванная транзакция
// рвёт и соседние запросы. Поэтому на своём компьютере обращения к базе идут по очереди.
// На боевом Postgres соединения независимы, и очередь не нужна: запросы идут как обычно.
let oneAtATime = false;
export function connect(connectionString) {
  if (!pool) {
    const conn = getDatabase(connectionString ? { connectionString } : undefined);
    pool = conn.pool;
    // Соединение может оборваться, когда база перезапускается. Это не повод ронять сайт:
    // следующий запрос возьмёт новое соединение.
    pool.on?.('error', (e) => console.error('база: соединение оборвалось:', e.message));
    oneAtATime = /localhost|127\.0\.0\.1/.test(conn.connectionString || '');
  }
  return pool;
}
export async function closeDb() {
  const p = pool;
  pool = undefined;
  await p?.end?.();
}

// ?, ?1, ?2 -> $1, $2. Знаки вопроса внутри кавычек не трогаем.
export function toPg(sql) {
  let out = '', n = 0, quote = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (quote) {
      out += c;
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; out += c; continue; }
    if (c === '?') {
      const num = /^\d+/.exec(sql.slice(i + 1));
      if (num) { out += '$' + num[0]; i += num[0].length; } else out += '$' + ++n;
      continue;
    }
    out += c;
  }
  return out;
}

class Statement {
  constructor(text) {
    this.text = toPg(text);
    this.values = [];
  }
  bind(...values) {
    this.values = values;
    return this;
  }
  async all(client) {
    // Внутри транзакции клиент уже свой, очередь не нужна: она снаружи
    const go = async () => (client ?? connect()).query(this.text, this.values);
    const r = client ? await go() : await inTurn(go);
    return { results: r.rows ?? [], success: true, meta: { changes: r.rowCount ?? 0 } };
  }
  async first(column) {
    const { results } = await this.all();
    const row = results[0] ?? null;
    return column && row ? row[column] : row;
  }
  run() {
    return this.all();
  }
}

export const prepare = (text) => new Statement(text);

let queue = Promise.resolve();
// Пускает работу по очереди, когда база этого требует
function inTurn(job) {
  if (!oneAtATime) return job();
  const run = queue.then(job, job);
  queue = run.then(() => {}, () => {});
  return run;
}

// Всё или ничего: так бронь и её ночи пишутся вместе
export const batch = (statements) => inTurn(() => runBatch(statements));

async function runBatch(statements) {
  const client = await connect().connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    const out = [];
    for (const s of statements) out.push(await s.all(client));
    await client.query('COMMIT');
    return out;
  } catch (e) {
    broken = true;
    await client.query('ROLLBACK').then(() => { broken = false; }).catch(() => {});
    throw e;
  } finally {
    // Соединение с незакрытой транзакцией обратно в котёл не отдаём: следующий запрос на нём упадёт
    client.release(broken);
  }
}

/** Объект базы в том виде, в каком его ждёт остальной код. */
export const database = () => ({ prepare, batch });

/** Занятая ночь: уникальный ключ не дал записать вторую такую же. */
export const isDuplicate = (e) => e?.code === '23505' || /duplicate key|UNIQUE constraint|PRIMARY KEY/i.test(String(e?.message));
