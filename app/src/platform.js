// Всё, что связано с Netlify: хранилище фото, файл страницы, адрес гостя, кэш.
// Остальной код платформу не знает: он берёт отсюда.

import { readFile } from 'node:fs/promises';
import { getStore } from '@netlify/blobs';
import { database } from './db.js';

/* ---------- хранилище фотографий ---------- */
// На Netlify это Blobs. Снаружи выглядит как put / get / delete, как раньше.
let store;
const photos = () => (store ??= getStore({ name: 'photos', consistency: 'strong' }));

export const photoStore = {
  async put(id, data) {
    await photos().set(id, data);
  },
  async get(id) {
    // null, если такого фото нет
    return photos().get(id, { type: 'stream' }).catch(() => null);
  },
  async delete(id) {
    await photos().delete(id).catch(() => {});
  },
};

/* ---------- файлы из public рядом с кодом ---------- */
// index.html и 404.html уезжают в функцию вместе с кодом: included_files в netlify.toml.
// В собранной функции они лежат не там, где в исходниках, поэтому ищем в нескольких местах.
const cache = new Map();
async function publicFile(name) {
  if (cache.has(name)) return cache.get(name);
  const tries = [
    new URL(`../public/${name}`, import.meta.url),
    new URL(`../../public/${name}`, import.meta.url),
    new URL(`../../../public/${name}`, import.meta.url),
    new URL(`../../../../public/${name}`, import.meta.url),
    `${process.cwd()}/public/${name}`,
  ];
  for (const where of tries) {
    try {
      const text = await readFile(where, 'utf8');
      cache.set(name, text);
      return text;
    } catch {}
  }
  throw new Error(`Не нашёл public/${name}. Проверьте included_files в netlify.toml`);
}

export const indexHtml = () => publicFile('index.html');

/* ---------- адрес гостя ---------- */
// Netlify кладёт его сюда. Сам адрес мы не храним, он нужен только для счётчика попыток.
export const clientIp = (req) =>
  req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';

/* ---------- окружение для кода ---------- */
// env — это переменные окружения плюс база и хранилище фото.
export function makeEnv(extra = {}) {
  return { ...process.env, DB: database(), PHOTOS: photoStore, ...extra };
}

/* ---------- дела, которые идут следом за ответом ---------- */
// На Cloudflare это был ctx.waitUntil: ответ уходил сразу, работа продолжалась.
// В функциях Netlify после ответа процесс могут остановить, и письмо не уйдёт.
// Поэтому собираем такие дела и дожидаемся их перед тем, как отдать ответ.
// Задержка небольшая, зато письмо не теряется. Запасной путь всё равно есть:
// очередь писем разбирает расписание раз в пять минут.
export function makeCtx() {
  const jobs = [];
  return {
    waitUntil(promise) {
      jobs.push(Promise.resolve(promise).catch((e) => console.error('фоновая задача:', e?.message || e)));
    },
    async done() {
      while (jobs.length) await Promise.allSettled(jobs.splice(0));
    },
  };
}

/* ---------- страница «такой страницы нет» ---------- */
export async function notFound() {
  const html = await publicFile('404.html').catch(() => 'Нет такой страницы');
  return new Response(html, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
}
