// Сайт на своём компьютере. Wrangler локально расписание не запускает, поэтому раз в минуту дёргаем его сами:
// письма и напоминания уходят так же, как на боевом сайте, пока открыт этот терминал.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { wrangler } from './wrangler.mjs';

wrangler(['d1', 'migrations', 'apply', 'domiki-test', '--local']); // база всегда подходит к коду
const bin = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const site = spawn(process.execPath, [bin, 'dev', ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false' } });
const port = process.argv[process.argv.indexOf('--port') + 1] * (process.argv.includes('--port') ? 1 : 0) || 8787;
const timer = setInterval(() => fetch(`http://localhost:${port}/cdn-cgi/handler/scheduled`).catch(() => {}), Number(process.env.TICK_MS) || 60_000);
site.on('exit', (code) => { clearInterval(timer); process.exit(code ?? 0); });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => site.kill(s));
