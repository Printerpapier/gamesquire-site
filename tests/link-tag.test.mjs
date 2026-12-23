// node tests/link-tag.test.mjs : our own link tag travels in the links only, and nothing is stored.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { ALL_SOURCES, MORE_SOURCES, targetFor } from '../functions/_lib/short-links.js';

const code = readFileSync(new URL('../assets/analytics.js', import.meta.url), 'utf8');
const SITE = 'https://gamesquire.app';
const PLAY = 'https://play.google.com/store/apps/details?id=com.squirebuilds.tabletracker';
const APPLE = 'https://apps.apple.com/app/id6804383196';

function visit(path, hrefs, blocked = false) {
  const links = hrefs.map((raw) => ({ raw, href: new URL(raw, SITE + path).href }));
  const url = new URL(SITE + path);
  const store = new Map([['gs_utm', 'old']]);
  let ready;
  const storage = {
    getItem: () => assert.fail('storage read'), setItem: () => assert.fail('storage written'),
    removeItem: (k) => { if (blocked) throw new Error('blocked'); store.delete(k); },
  };
  const ctx = {
    document: {
      get referrer() { return assert.fail('referrer read'); },
      addEventListener: (name, fn) => { if (name === 'DOMContentLoaded') ready = fn; },
      querySelectorAll: (q) => links.filter((l) => l.raw.startsWith(/\^="([^"]+)"/.exec(q)[1])),
    },
    sessionStorage: storage, localStorage: storage, navigator: { userAgent: 'x' }, URL, URLSearchParams,
    location: { hostname: 'test.invalid', origin: url.origin, search: url.search, pathname: url.pathname },
  };
  ctx.window = ctx;
  vm.runInNewContext(code, ctx);
  ready();
  if (!blocked) assert.equal(store.size, 0, 'old stored tag removed');
  return links.map((l) => l.href);
}

const tag = 'utm_source=reddit&utm_medium=social&utm_campaign=marketing';
const all = ['/guides', '/#news', '#top', 'https://my.gamesquire.app', PLAY, APPLE, 'https://x.com/SquireBuilds', 'mailto:support@squirebuilds.com', '//example.org/a'];
const [guides, news, top, web, play, apple, ...others] = visit('/?' + tag, all);
assert.equal(guides, `${SITE}/guides?${tag}`);
assert.equal(news, `${SITE}/?${tag}#news`);
assert.equal(top, `${SITE}/?${tag}#top`);
assert.equal(web, `https://my.gamesquire.app/?${tag}`);
assert.equal(new URL(play).searchParams.get('referrer'), tag);
assert.equal(new URL(apple).searchParams.get('ct'), 'reddit');
assert.equal(new URL(apple).searchParams.get('pt'), '129168901');
assert.deepEqual(others, ['https://x.com/SquireBuilds', 'mailto:support@squirebuilds.com', 'https://example.org/a']);

assert.equal(visit('/?' + tag, ['/assets/a.jpg'])[0], SITE + '/assets/a.jpg');

// A second page passes it on again, also when storage is blocked.
assert.equal(visit(new URL(guides).pathname + new URL(guides).search, ['https://my.gamesquire.app'], true)[0], `https://my.gamesquire.app/?${tag}`);

// Links that already say where they come from keep it.
const fixed = [`https://my.gamesquire.app/?utm_source=google&utm_medium=guide-page&utm_campaign=how-to-play-azul`, `${PLAY}&referrer=utm_source%3Dfriend`, `${APPLE}?ct=how-to-play-azul`];
assert.deepEqual(visit('/?' + tag, fixed), fixed);

// Only a listed or plain source goes along; an unknown part is left out.
const plain = all.map((h) => new URL(h, SITE + '/').href);
for (const q of ['', '?utm_source=vincent%40example.com', '?utm_medium=social', '?gclid=1&fbclid=2']) {
  const got = visit('/' + q, all); got.splice(2, 1);
  const want = [...plain]; want.splice(2, 1);
  assert.deepEqual(got, want, q);
}
assert.equal(visit('/?utm_source=newsletter&utm_medium=email&utm_campaign=release-1-4-1&utm_term=bob&utm_content=u123&id=9', ['/guides'])[0], `${SITE}/guides?utm_source=newsletter&utm_medium=email&utm_campaign=release-1-4-1`);
assert.equal(visit('/?utm_source=newsletter&utm_campaign=release-1-4-1-u99', ['/guides'])[0], `${SITE}/guides?utm_source=newsletter`);

// ChatGPT's own tag is passed on, and only that one word.
assert.equal(visit('/?utm_source=chatgpt.com&conversation=secret', ['/guides'])[0], SITE + '/guides?utm_source=chatgpt.com');

assert.equal(visit('/?utm_source=chatgpt&utm_medium=agent', ['/guides'])[0], SITE + '/guides?utm_source=chatgpt&utm_medium=agent');
const [, bare] = visit('/?utm_source=chatgpt.com', ['/guides', PLAY]);
assert.equal(new URL(bare).searchParams.get('referrer'), 'utm_source=chatgpt.com');

// An outside tag with a part we do not know keeps its source and loses that part.
assert.equal(visit('/?utm_source=ig&utm_medium=social&utm_content=link_in_bio', ['/guides'])[0], SITE + '/guides?utm_source=ig&utm_medium=social');
assert.equal(visit('/?utm_source=gemini&utm_medium=other&utm_campaign=other', ['/guides'])[0], SITE + '/guides?utm_source=gemini');

// A source that is not listed: the app's own test cases (PLAIN_NAME_CASES in its scripts/test-signup-source-parse.mjs).
const PLAIN_NAME_CASES = [
  ['pinterest', true],
  ['newsletter.example', true],
  ['chatgpt.com.evil', true],
  ['notchatgpt.com', true],
  ['google', true],
  ['boardgame-arena', true],
  ['top10games', true],
  ['qq', true],
  ['vincent@example.com', false],
  ['vincent%40example.com', false],
  ['550e8400-e29b-41d4-a716-446655440000', false],
  ['a50e8400-e29b', false],
  ['iwar2x9kd83klm4pq', false],
  ['cj0kcqia', true],
  ['abc12345', false],
  ['u-12-34-56-78', false],
  ['deadbeef12', false],
  ['xk7f9q2m', false],
  ['qzxwvtk', false],
  ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', false],
  ['a', false],
  ['12345', false],
  ['.hidden', false],
  ['red!dit', false],
  ['two words', false],
  ['', false],
];
for (const [name, ok] of PLAIN_NAME_CASES) {
  const got = visit('/?utm_source=' + encodeURIComponent(name) + '&utm_medium=mystery', ['/guides'])[0];
  assert.equal(got, SITE + '/guides' + (ok ? '?utm_source=' + name : ''), name);
}
assert.equal(visit('/?utm_source=Pinterest&utm_medium=social', ['/guides'])[0], SITE + '/guides?utm_source=pinterest&utm_medium=social');

// Every short link we hand out is on the list, whole.
for (const source of ALL_SOURCES) {
  const q = new URL(targetFor(source, MORE_SOURCES.includes(source) ? 'more' : 'web'), SITE).search;
  assert.equal(new URL(visit('/' + q, ['/guides'])[0]).search, q, source);
}
console.log('link tag: all checks passed');
