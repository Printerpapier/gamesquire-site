// node tests/news-local.mjs : the form's function under `wrangler pages dev` with a local D1 and Cloudflare's published
// Turnstile test keys. Sends nothing: it runs a throwaway COPY of the site in the temp folder, with Resend pointed at a
// stub in this script. Test keys answer hostname "example.com" and no action, so the copy also expects that (the real
// check is covered by news-signup.test.mjs). `--serve` keeps one passing server up for a look in a browser.
import { spawn, execSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url));
const PORT = 8799;
const STUB = 8798;
const base = `http://127.0.0.1:${PORT}`;
const PASS = '1x0000000000000000000000000000000AA';
const FAIL = '2x0000000000000000000000000000000AA';
const SPENT = '3x0000000000000000000000000000000AA';

const site = mkdtempSync(join(tmpdir(), 'gs-news-'));
cpSync(root, site, { recursive: true, filter: (p) => !/[\\/](\.git|\.wrangler|node_modules)$/.test(p) });
function patch(file, from, to) {
  const path = join(site, file);
  const text = readFileSync(path, 'utf8');
  assert.ok(text.search(from) >= 0, `${file}: ${from}`);
  writeFileSync(path, text.replace(from, to));
}
patch('functions/_lib/news.js', "'https://api.resend.com'", `'http://127.0.0.1:${STUB}'`);
patch('functions/api/news-signup.js', "const HOSTNAME = 'gamesquire.app';", "const HOSTNAME = 'example.com';");
patch('functions/api/news-signup.js', ' && result.action === ACTION', '');
patch('assets/waitlist.js', /var TURNSTILE_SITE_KEY = '[^']*';/, "var TURNSTILE_SITE_KEY = '1x00000000000000000000AA';");

function config(withDb) {
  const db = withDb ? '\n[[d1_databases]]\nbinding = "NEWS_DB"\ndatabase_name = "news"\ndatabase_id = "local-news"\n' : '';
  writeFileSync(join(site, 'wrangler.toml'), `name = "news-local"\npages_build_output_dir = "."\ncompatibility_date = "2026-10-01"\n${db}`);
}

let mails = [];
const stub = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (req.url === '/emails') mails.push(JSON.parse(body).to);
    res.end('{}');
  });
}).listen(STUB, '127.0.0.1');

function d1(args) {
  execSync(`npx wrangler d1 execute news --local --yes ${args}`, { cwd: site, stdio: 'pipe' });
}

let server;
async function start(turnstile, withDb = true) {
  config(withDb);
  const vars = { RESEND_API_KEY: 'stub', RESEND_NEWS_SEGMENT_ID: 'stub', NEWS_SIGNUP_SECRET: 'local-only', TURNSTILE_SECRET_KEY: turnstile };
  const bindings = Object.entries(vars).map(([k, v]) => `--binding ${k}=${v}`).join(' ');
  server = spawn(`npx wrangler pages dev --port ${PORT} --ip 127.0.0.1 ${bindings}`, { cwd: site, shell: true, stdio: 'ignore' });
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await fetch(base).then((r) => r.ok, () => false)) return;
  }
  throw new Error('dev server did not start');
}
async function stop() {
  // Only the process tree this script started.
  if (process.platform === 'win32') execSync(`taskkill /PID ${server.pid} /T /F`, { stdio: 'ignore' });
  else server.kill();
  await new Promise((r) => setTimeout(r, 1500));
}

async function post(email, ip, token = 'XXXX.DUMMY.TOKEN.XXXX') {
  const body = new FormData();
  body.set('email', email);
  if (token !== null) body.set('cf-turnstile-response', token);
  return (await fetch(`${base}/api/news-signup`, { method: 'POST', body, headers: { 'CF-Connecting-IP': ip } })).status;
}
const clear = () => (d1('--command "DELETE FROM news_sends"'), (mails = []));
// The email goes out after the answer.
const sent = async () => (await new Promise((r) => setTimeout(r, 1500)), mails.length);
const check = (name, actual, expected) => {
  assert.deepEqual(actual, expected, name);
  console.log(`ok   ${name}: ${JSON.stringify(actual)}`);
};

config(true);
d1('--file migrations/0001_news_sends.sql');

if (process.argv.includes('--serve')) {
  await start(PASS);
  console.log(`serving ${base} (Ctrl+C to stop), pid ${process.pid}, site copy ${site}`);
} else {
  try {
    await start(PASS);
    clear();
    check('normal', [await post('a@example.com', '192.0.2.1'), await sent()], [200, 1]);
    check('missing token', [await post('b@example.com', '192.0.2.2', null), await sent()], [403, 1]);
    check('same address twice', [await post('a@example.com', '192.0.2.3'), await sent()], [200, 1]);
    clear();
    const four = [];
    for (let i = 1; i <= 4; i++) four.push(await post(`v${i}@example.com`, '192.0.2.9'));
    check('4th from one visitor', [four, await sent()], [[200, 200, 200, 429], 3]);
    clear();
    for (let i = 1; i <= 30; i++) await post(`d${i}@example.com`, `203.0.113.${i}`);
    check('31st of the day', [await post('d31@example.com', '203.0.113.31'), await sent()], [429, 30]);
    clear();
    const many = await Promise.all(Array.from({ length: 45 }, (_, i) => post(`p${i}@example.com`, `203.0.113.${i + 1}`)));
    check('45 in parallel', [many.filter((s) => s === 200).length, many.filter((s) => s === 429).length, await sent()], [30, 15, 30]);
    clear();
    await Promise.all(Array.from({ length: 10 }, (_, i) => post(`q${i}@example.com`, '192.0.2.50')));
    check('10 in parallel, one visitor', await sent(), 3);
    await stop();
    for (const [name, secret] of [['failed token (always fails)', FAIL], ['spent token', SPENT]]) {
      await start(secret);
      clear();
      check(name, [await post('a@example.com', '192.0.2.1'), await sent()], [403, 0]);
      await stop();
    }
    await start(PASS, false);
    mails = [];
    check('NEWS_DB missing', [await post('a@example.com', '192.0.2.1'), await sent()], [503, 0]);
  } finally {
    await stop().catch(() => {});
    stub.close();
    try {
      rmSync(site, { recursive: true, force: true });
    } catch {
      console.log(`left behind: ${site}`);
    }
  }
}
