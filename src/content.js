// Чтение настроек, текстов и домиков из базы.
import { LANGS } from './lib.js';
import { SETTINGS } from './defaults.js';

export async function getSettings(env) {
  const { results } = await env.DB.prepare('SELECT section, value FROM settings').all();
  const saved = Object.fromEntries(results.map((r) => [r.section, JSON.parse(r.value)]));
  return Object.fromEntries(Object.entries(SETTINGS).map(([k, def]) => [k, { ...def, ...saved[k] }]));
}

// { 'site.title': { de: '...', ru: '...' } }
export async function getTexts(env, prefix = '') {
  const { results } = await env.DB.prepare("SELECT key, lang, value FROM texts WHERE key LIKE ? || '%'").bind(prefix).all();
  const out = {};
  for (const r of results) (out[r.key] ||= {})[r.lang] = r.value;
  return out;
}

// Текст на нужном языке; если его ещё не перевели, любой заполненный
export function pick(texts, key, lang) {
  const t = texts[key];
  if (!t) return '';
  return t[lang] || LANGS.map((l) => t[l]).find(Boolean) || '';
}

export const getHouses = async (env, onlyActive = true) =>
  (await env.DB.prepare(`SELECT * FROM houses ${onlyActive ? 'WHERE active = 1' : ''} ORDER BY position, id`).all())
    .results.map((h) => ({ ...h, tags: JSON.parse(h.tags) }));

export const getSeasons = async (env) => (await env.DB.prepare('SELECT * FROM seasons ORDER BY date_from, id').all()).results;

export const houseName = (texts, id, lang) => pick(texts, `house.${id}.name`, lang) || `№ ${id}`;
