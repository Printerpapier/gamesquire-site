# Switching the news sign-up form on (and off)

The form is off until everything below exists: with anything missing it answers "Could not submit" and sends nothing.
Type every value straight into the Cloudflare or Resend page. Never put one in a file, a chat or this document (the
one exception is the Turnstile **site key**, which is public). About 20 minutes.

The news list itself (segment `News`, the `consent_source` and `consent_at` properties) is described in the GameSquire
repo, `docs/news-opt-in.md`. The app's News switch uses the same list, so those two probably exist already.

## In Resend (resend.com, the squirebuilds.com team)

1. **Domains**: check `squirebuilds.com` shows as verified, with open and click tracking off.
2. **Audience, Segments**: open `News` (create it if it is not there). Keep the tab open: step 9 needs its ID.
3. **Audience, Properties**: check there are two text properties, `consent_source` and `consent_at`.
4. **API Keys, Create API key**: name `gamesquire-site news form`, permission **Full access**. Keep the tab open for
   step 9; Resend shows the key once.

## In Cloudflare (dash.cloudflare.com)

5. **Turnstile, Add widget**: name `gamesquire news form`, hostname `gamesquire.app` only, mode **Managed**,
   pre-clearance off, **Create**. It shows a **Site Key** and a **Secret Key**.
6. **Storage & Databases, D1 SQL database, Create database**: name `gamesquire-news`; under data location choose
   **Specify jurisdiction, European Union** (it cannot be changed later); **Create**.
7. Open that database, **Console**, paste this and press **Execute**:

       CREATE TABLE IF NOT EXISTS news_sends (id INTEGER PRIMARY KEY, email_hash TEXT NOT NULL, ip_hash TEXT NOT NULL, created_at INTEGER NOT NULL, sent INTEGER NOT NULL);
       CREATE INDEX IF NOT EXISTS news_sends_time ON news_sends (created_at);

8. **Workers & Pages, gamesquire-site, Settings, Bindings, Add, D1 database** (Production): variable name `NEWS_DB`,
   database `gamesquire-news`, **Save**.
9. Same project, **Settings, Variables and Secrets** (Production), **Add** four times, each with **Encrypt** on:

   | Variable name | Value |
   |---|---|
   | `TURNSTILE_SECRET_KEY` | the Secret Key from step 5 |
   | `RESEND_API_KEY` | the key from step 4 |
   | `RESEND_NEWS_SEGMENT_ID` | the ID of the `News` segment |
   | `NEWS_SIGNUP_SECRET` | a long random text you make up (40 characters or more, from a password generator) |

## Publish

10. Give Claude the **Site Key** from step 5. Claude puts it in `assets/waitlist.js` (`TURNSTILE_SITE_KEY`), updates the
    privacy page, merges the branch into `main` and, after your yes, deploys:

        npx wrangler pages deploy . --project-name=gamesquire-site --branch=main --commit-dirty=true

    Bindings and secrets only take effect with a deployment, so steps 8 and 9 come before this one.

## Test (on gamesquire.app itself; preview addresses are refused on purpose)

11. Browsers that visited in the last 4 hours may still hold the old form script: use a private window.
    Open https://gamesquire.app, tap the email field: a small Cloudflare box appears under the button. Enter your own
    address and press **Keep me posted**. Expect "Almost there" and one email.
12. Press the link in the email, then **Yes, send me news**. In Resend the address is in `News` with
    `consent_source = gamesquire.app`.
13. Sign up the same address again: the same "Almost there", and **no** second email (one per address per day).
14. In the D1 **Console**, `SELECT * FROM news_sends;` shows only scrambled codes, no address.

## The limits

In any 24 hours: 30 confirmation emails in total, 3 sign-ups per visitor, 1 email per address. To start over while
testing: `DELETE FROM news_sends;` in the D1 Console.

## Switching it off

- **At once, no deploy:** in Resend, **API Keys**, delete `gamesquire-site news form`. Nothing can be sent. Links
  already in people's inboxes stop working too.
- **Properly:** in Cloudflare delete the `TURNSTILE_SECRET_KEY` secret and have Claude deploy. The form answers
  "Could not submit" and links already sent still work.
- Then run `DELETE FROM news_sends;` in the D1 Console: old rows are only removed when someone signs up.
- Back on: add the deleted value again (step 4 or 5 gives a new one) and deploy.

## For the privacy page

- The form loads **Cloudflare Turnstile**, only once someone touches it, to tell people from bots. Cloudflare processes
  the visitor's IP address, browser and connection details for that, and also uses them to improve its bot detection
  (https://www.cloudflare.com/turnstile-privacy-policy/). Name Cloudflare among the providers outside the EU.
- To limit abuse we keep a **keyed hash** of the email address and of the IP address (for IPv6, of the network part)
  with the time. It is deleted at the first sign-up after 2 days; Cloudflare's database recovery history can hold it up
  to 30 days longer. Basis: legitimate interest in stopping abuse.

## For a developer

Tests: `node tests/news-signup.test.mjs` (stubbed, includes the hostname and action check) and
`node tests/news-local.mjs` (under `wrangler pages dev` with a local D1 and Cloudflare's test keys). Neither sends
email. There is deliberately no wrangler configuration file in this repo: Pages would then take it as the only source
of the project's settings and lock them in the dashboard.
