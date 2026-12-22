// POST /api/news-signup: the gamesquire.app form. Sends ONE confirmation email with a signed link and adds nobody to
// anything; /api/news-confirm does that when the link is tapped. Replaced the Formspree 1.0 waitlist on 2026-10-09.
//
// Abuse: the honeypot field answers "ok" and sends nothing. Every other request needs a fresh Cloudflare Turnstile
// token (checked with Cloudflare, for this hostname and action), and then passes the limits in D1 (binding NEWS_DB,
// migrations/0001_news_sends.sql), counted over any 24 hours:
//   - 30 emails in total,
//   - 3 sign-ups per visitor (IPv4 address, or IPv6 /64),
//   - 1 email per address.
// The total and visitor limits answer 429 whatever the address is. A second sign-up for the same address answers "ok"
// like the first and uses up a visitor slot like the first, and the email is sent after the answer has gone, so neither
// the answer nor its timing tells whether an address is known. A failed send is only logged.
// An address that is already on the list gets an email saying so, without a link. The page says the same to everyone.
// Only keyed hashes are stored. Anything missing (a value, the database, its table) means 503 and no email.

import { cleanEmail, hmac, makeToken, resend } from '../_lib/news.js';

// Never the address the request came in on: the pages.dev copy has the same secrets.
const SITE = 'https://gamesquire.app';

const DAY = 86400000;
const TOTAL_PER_DAY = 30;
const PER_VISITOR_PER_DAY = 3;
const KEEP_DAYS = 2;
const LOOKUP_MS = 5000;
const HOSTNAME = 'gamesquire.app';
const ACTION = 'news';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

// One statement, so two requests at the same moment cannot both take the last slot.
const RESERVE = `
INSERT INTO news_sends (email_hash, ip_hash, created_at, sent)
SELECT ?1, ?2, ?3, NOT EXISTS (SELECT 1 FROM news_sends WHERE email_hash = ?1 AND sent = 1 AND created_at > ?4)
WHERE (SELECT COUNT(*) FROM news_sends WHERE sent = 1 AND created_at > ?4) < ${TOTAL_PER_DAY}
  AND (SELECT COUNT(*) FROM news_sends WHERE ip_hash = ?2 AND created_at > ?4) < ${PER_VISITOR_PER_DAY}
RETURNING id, sent`;

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

// An IPv6 visitor usually holds a whole /64, so count that and not the single address.
function visitorNet(ip) {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head, tail] = ip.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const groups = tail === undefined ? start : [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end];
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':');
}

async function isHuman(secret, token, ip) {
  if (!token || token.length > 2048) return false;
  try {
    const res = await fetch(SITEVERIFY, {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(10000),
    });
    const result = await res.json();
    if (result.success === true && result.hostname === HOSTNAME && result.action === ACTION) return true;
    console.log('turnstile refused', result['error-codes'], result.hostname, result.action);
  } catch (err) {
    console.log('turnstile unreachable', err.name);
  }
  return false;
}

export async function onRequestPost({ request, env, waitUntil }) {
  const { RESEND_API_KEY, NEWS_SIGNUP_SECRET, RESEND_NEWS_SEGMENT_ID, TURNSTILE_SECRET_KEY, NEWS_DB } = env;
  if (!RESEND_API_KEY || !NEWS_SIGNUP_SECRET || !RESEND_NEWS_SEGMENT_ID || !TURNSTILE_SECRET_KEY || !NEWS_DB) {
    return reply({ error: 'not configured' }, 503);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return reply({ error: 'bad request' }, 400);
  }
  if (String(form.get('_gotcha') ?? '') !== '') return reply({ ok: true });
  const email = cleanEmail(form.get('email'));
  if (!email) return reply({ error: 'email' }, 400);

  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const human = await isHuman(TURNSTILE_SECRET_KEY, String(form.get('cf-turnstile-response') ?? ''), ip);
  if (!human) return reply({ error: 'check' }, 403);

  // "limit|..." can never be the body of a link token (base64url), so a stored hash is never a valid signature.
  const emailHash = await hmac(NEWS_SIGNUP_SECRET, `limit|email|${email.replace(/\+[^@]*@/, '@')}`);
  const ipHash = await hmac(NEWS_SIGNUP_SECRET, `limit|ip|${visitorNet(ip)}`);
  const now = Date.now();
  let row;
  try {
    const [, reserved] = await NEWS_DB.batch([
      NEWS_DB.prepare('DELETE FROM news_sends WHERE created_at < ?1').bind(now - KEEP_DAYS * DAY),
      NEWS_DB.prepare(RESERVE).bind(emailHash, ipHash, now, now - DAY),
    ]);
    row = reserved.results[0];
  } catch (err) {
    console.log('news limits unavailable', err.message);
    return reply({ error: 'not configured' }, 503);
  }
  if (!row) return reply({ error: 'limit' }, 429);
  if (row.sent) waitUntil(sendEmail(env, email, now, row.id));
  return reply({ ok: true });
}

// Subscribed and in the News segment. When Resend cannot tell, the answer is no: the usual confirmation email is always safe.
async function onList(key, segmentId, email) {
  const path = `/contacts/${encodeURIComponent(email)}`;
  // Both lookups together: a hanging one must leave time to send the email before the background work is cut off.
  const signal = AbortSignal.timeout(LOOKUP_MS);
  try {
    const contact = await resend(key, 'GET', path, undefined, {}, signal);
    if (!contact.ok || (await contact.json()).unsubscribed !== false) return false;
    const segments = await resend(key, 'GET', `${path}/segments?limit=100`, undefined, {}, signal);
    return segments.ok && (await segments.json()).data.some((s) => s.id === segmentId);
  } catch {
    return false;
  }
}

const ALREADY = {
  subject: 'You are already on the GameSquire news list',
  text:
    'Someone, hopefully you, just signed up for GameSquire news with this address. You are already on the list, so you are all set.\n\n' +
    'We write a few times a year, by email or app notification, about new releases and what is new in GameSquire. Never ads. ' +
    'Every news email has an unsubscribe link.\n\n' +
    'If this was not you, ignore this email: nothing has changed.\n\n' +
    'Vincent, GameSquire',
};

async function confirmation(secret, email, now) {
  const link = `${SITE}/api/news-confirm?t=${await makeToken(secret, email, now)}`;
  return {
    subject: 'Confirm: GameSquire news',
    text:
      'Someone, hopefully you, asked to hear GameSquire news at this address.\n\n' +
      'Open this link and press the button to confirm. We will write a few times a year, by email or app notification, about new releases and what is new in ' +
      `GameSquire. Never ads.\n\n${link}\n\n` +
      'The link works for 7 days. If you did not ask, ignore this email and you will not hear from us again.\n\n' +
      'Vincent, GameSquire',
  };
}

async function sendEmail({ RESEND_API_KEY, RESEND_NEWS_SEGMENT_ID, NEWS_SIGNUP_SECRET, NEWS_DB }, email, now, rowId) {
  try {
    const known = await onList(RESEND_API_KEY, RESEND_NEWS_SEGMENT_ID, email);
    const message = known ? ALREADY : await confirmation(NEWS_SIGNUP_SECRET, email, now);
    const res = await resend(
      RESEND_API_KEY,
      'POST',
      '/emails',
      {
        from: 'GameSquire <support@squirebuilds.com>',
        to: email,
        ...message,
      },
      // The same key on the helper's retry, so a server error cannot turn one sign-up into two emails.
      { 'Idempotency-Key': `news-signup/${crypto.randomUUID()}` },
    );
    if (res.ok) return;
    console.log('resend refused', res.status);
  } catch (err) {
    console.log('resend unreachable', err.name);
  }
  // It may or may not have gone out, so the slot stays counted. Only the address is freed, to allow another try.
  await NEWS_DB.prepare("UPDATE news_sends SET email_hash = '' WHERE id = ?1").bind(rowId).run().catch(() => null);
}
