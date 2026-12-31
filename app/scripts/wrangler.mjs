// Запуск wrangler напрямую через Node, без npx и командной строки: одинаково работает на Linux, Windows и macOS.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
export function wrangler(args, stdio = ['ignore', 'pipe', 'inherit']) {
  if (!existsSync(bin)) throw new Error('Сначала выполните npm install в этой папке');
  return execFileSync(process.execPath, [bin, ...args], { encoding: 'utf8', stdio, env: { ...process.env, WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false' } });
}
