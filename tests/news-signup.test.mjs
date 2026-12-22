// node tests/news-signup.test.mjs : the sign-up function with Turnstile, Resend and D1 stubbed. Sends nothing.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/news-signup.js';

const SQL = readFileSync(new URL('../migrations/0001_news_sends.sql', import.meta.url), 'utf8');

function d1(db) {
  const prepare = (sql) => {
    let args = [];
    const exec = () => ({ results: db.prepare(sql).all(...args) });
    const statement = { bind: (...a) => ((args = a), statement), run: async () => exec(), exec };
    return statement;
  };
  return {
    prepare,
    // One transaction, as in D1. The pause lets parallel requests reach this point together.
    batch: async (list) => (await new Promise((r) => setTimeout(r, 5)), list.map((s) => s.exec())),
  };
}

let mails = [];
let verify, resendStatus, contact, segments, lastMail, db, env;
const human = { success: true, hostname: 'gamesquire.app', action: 'news' };
const spent = new Set();

globalThis.fetch = async (url, init) => {
  if (String(url).includes('siteverify')) {
    const token = init.body.get('response');
    if (spent.has(token)) return Response.json({ success: false, 'error-codes': ['timeout-or-duplicate'] });
    spent.add(token);
    return Response.json(verify);
  }
  if (init.method === 'GET') {
    const reply = String(url).includes('/segments') ? segments : contact;
    if (reply === 'hangs') {
      return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
    }
    if (reply === 'down') throw new TypeError('network');
    return reply ? Response.json(reply) : new Response('{}', { status: 404 });
  }
  assert.equal(String(url), 'https://api.resend.com/emails');
  lastMail = JSON.parse(init.body);
  if (resendStatus < 300) mails.push(lastMail.to);
  return new Response('{}', { status: resendStatus });
};
console.log = () => {};

function reset() {
  db = new DatabaseSync(':memory:');
  db.exec(SQL);
  mails = [];
  verify = human;
  resendStatus = 200;
  contact = segments = null;
  spent.clear();
  env = { RESEND_API_KEY: 'k', NEWS_SIGNUP_SECRET: 's', RESEND_NEWS_SEGMENT_ID: 'seg', TURNSTILE_SECRET_KEY: 't', NEWS_DB: d1(db) };
}

let n = 0;
async function post(email, { ip = '192.0.2.1', token = `token-${++n}`, gotcha } = {}) {
  const body = new FormData();
  body.set('email', email);
  if (token !== null) body.set('cf-turnstile-response', token);
  if (gotcha) body.set('_gotcha', gotcha);
  const request = new Request('https://gamesquire.app/api/news-signup', { method: 'POST', body, headers: { 'CF-Connecting-IP': ip } });
  const background = [];
  const res = await onRequestPost({ request, env, waitUntil: (p) => background.push(p) });
  await Promise.all(background);
  return `${res.status} ${await res.text()}`;
}
const OK = '200 {"ok":true}';
const CHECK = '403 {"error":"check"}';
const LIMIT = '429 {"error":"limit"}';
const rows = () => db.prepare('SELECT * FROM news_sends').all();

const tests = {
  async 'normal sign-up sends one email and stores only hashes'() {
    assert.equal(await post('a@example.com'), OK);
    assert.deepEqual(mails, ['a@example.com']);
    assert.ok(!JSON.stringify(rows()).match(/example|192\.0/));
  },
  async 'missing, over-long, failed and reused token send nothing'() {
    assert.equal(await post('a@example.com', { token: null }), CHECK);
    assert.equal(await post('a@example.com', { token: 'x'.repeat(2049) }), CHECK);
    verify = { success: false };
    assert.equal(await post('a@example.com'), CHECK);
    verify = human;
    assert.equal(await post('a@example.com', { token: 'once' }), OK);
    assert.equal(await post('b@example.com', { token: 'once' }), CHECK);
    assert.equal(mails.length, 1);
  },
  async 'wrong hostname or action is refused'() {
    for (const bad of [{ hostname: 'evil.example' }, { action: 'login' }, { action: undefined }]) {
      verify = { ...human, ...bad };
      assert.equal(await post('a@example.com'), CHECK);
    }
    assert.equal(mails.length, 0);
  },
  async 'honeypot answers ok and sends nothing'() {
    assert.equal(await post('a@example.com', { gotcha: 'x', token: null }), OK);
    assert.equal(mails.length, 0);
  },
  async 'same address twice: same answer, one email'() {
    assert.equal(await post('a@example.com'), OK);
    assert.equal(await post('A@Example.com ', { ip: '192.0.2.2' }), OK);
    assert.equal(mails.length, 1);
  },
  async '4th from one visitor is refused, known address or not'() {
    await post('known@example.com', { ip: '198.51.100.9' });
    for (const e of ['known@example.com', 'b@example.com', 'c@example.com']) assert.equal(await post(e), OK);
    assert.equal(await post('d@example.com'), LIMIT);
    assert.equal(await post('known@example.com'), LIMIT);
    assert.equal(mails.length, 3);
  },
  async 'IPv6 visitors are counted per /64'() {
    for (let i = 1; i <= 3; i++) await post(`${i}@example.com`, { ip: `2001:db8:0:1::${i}` });
    assert.equal(await post('4@example.com', { ip: '2001:0db8:0000:0001:ffff:ffff:ffff:ffff' }), LIMIT);
    assert.equal(await post('5@example.com', { ip: '2001:db8:0:2::1' }), OK);
  },
  async '31st email of the day is refused; a day later it works again'() {
    for (let i = 1; i <= 30; i++) assert.equal(await post(`${i}@example.com`, { ip: `203.0.113.${i}` }), OK);
    assert.equal(await post('31@example.com', { ip: '203.0.113.31' }), LIMIT);
    assert.equal(await post('1@example.com', { ip: '203.0.113.32' }), LIMIT);
    assert.equal(mails.length, 30);
    db.exec(`UPDATE news_sends SET created_at = created_at - ${86400000 + 1000}`);
    assert.equal(await post('1@example.com', { ip: '203.0.113.1' }), OK);
    assert.equal(mails.length, 31);
  },
  async 'rows older than 2 days are deleted'() {
    await post('a@example.com');
    db.exec(`UPDATE news_sends SET created_at = created_at - ${2 * 86400000 + 1000}`);
    await post('b@example.com');
    assert.equal(rows().length, 1);
  },
  async 'parallel requests cannot pass a limit'() {
    const many = await Promise.all(Array.from({ length: 50 }, (_, i) => post(`p${i}@example.com`, { ip: `203.0.113.${i}` })));
    assert.equal(many.filter((r) => r === OK).length, 30);
    assert.equal(mails.length, 30);
    reset();
    await Promise.all(Array.from({ length: 10 }, (_, i) => post(`p${i}@example.com`)));
    assert.equal(mails.length, 3);
    reset();
    await Promise.all(Array.from({ length: 10 }, (_, i) => post('same@example.com', { ip: `203.0.113.${i}` })));
    assert.equal(mails.length, 1);
  },
  async 'anything missing means 503 and no email'() {
    for (const name of Object.keys(env)) {
      const whole = env;
      env = { ...whole, [name]: undefined };
      assert.equal((await post('a@example.com')).slice(0, 3), '503', name);
      env = whole;
    }
    db.exec('DROP TABLE news_sends');
    assert.equal((await post('a@example.com')).slice(0, 3), '503');
    assert.equal(mails.length, 0);
  },
  async 'a failed send keeps the slot counted and frees the address'() {
    for (const status of [422, 500]) {
      reset();
      resendStatus = status;
      assert.equal(await post('a@example.com'), OK);
      resendStatus = 200;
      assert.equal(await post('a@example.com'), OK);
      assert.equal(mails.length, 1);
      assert.equal(rows().filter((r) => r.sent).length, 2);
    }
  },
  async 'spellings of one address cannot get round one email a day'() {
    for (const bad of ['x<a@example.com>', 'a@example.com.', 'a@example..com', 'a@example.com,b', 'a.@example.com']) {
      assert.equal(await post(bad), '400 {"error":"email"}', bad);
    }
    assert.equal(await post('a@example.com'), OK);
    assert.equal(await post('a+2@example.com'), OK);
    assert.deepEqual(mails, ['a@example.com']);
  },
  async 'already on the list: same answer, an email saying so, without a link'() {
    contact = { unsubscribed: false };
    segments = { data: [{ id: 'other' }, { id: 'seg' }] };
    assert.equal(await post('a@example.com'), OK);
    assert.equal(await post('a@example.com'), OK);
    assert.deepEqual(mails, ['a@example.com']);
    assert.match(lastMail.subject, /already on/);
    assert.ok(!lastMail.text.includes('news-confirm'));
  },
  async 'unsubscribed, on another list or unknown: the usual confirmation'() {
    const seg = { data: [{ id: 'seg' }] };
    for (const [c, s] of [[{ unsubscribed: true }, seg], [{ unsubscribed: false }, { data: [{ id: 'other' }] }], [null, null], ['down', seg], ['hangs', seg], [{ unsubscribed: false }, 'hangs'], [{ unsubscribed: false }, 'down'], [{ unsubscribed: false }, {}]]) {
      reset();
      contact = c;
      segments = s;
      assert.equal(await post('a@example.com'), OK);
      assert.match(lastMail.subject, /^Confirm/);
      assert.ok(lastMail.text.includes('/api/news-confirm?t='));
      assert.equal(mails.length, 1);
    }
  },
  async 'the answer does not wait for the email'() {
    let release;
    const real = globalThis.fetch;
    globalThis.fetch = (url, init) => (String(url).includes('resend') ? new Promise((r) => (release = r)) : real(url, init));
    const body = new FormData();
    body.set('email', 'a@example.com');
    body.set('cf-turnstile-response', 'slow');
    const request = new Request('https://gamesquire.app/api/news-signup', { method: 'POST', body });
    const res = await onRequestPost({ request, env, waitUntil: () => {} });
    assert.equal(res.status, 200);
    globalThis.fetch = real;
    release?.(new Response('{}'));
  },
};

// AbortSignal.timeout does not keep Node running by itself.
const awake = setInterval(() => {}, 1000);
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  reset();
  try {
    await run();
    process.stdout.write(`ok   ${name}\n`);
  } catch (err) {
    failed++;
    process.stdout.write(`FAIL ${name}\n${err.stack}\n`);
  }
}
process.stdout.write(`${Object.keys(tests).length - failed}/${Object.keys(tests).length} passed\n`);
process.exit(failed ? 1 : 0);
