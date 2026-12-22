-- One row per accepted news sign-up, for the sending limits in functions/api/news-signup.js.
-- Holds keyed hashes only, never an address or an IP. Rows older than 2 days are deleted by the function.
-- sent = 0: the address already had an email in the last 24 hours (counts for the visitor limit only).
CREATE TABLE IF NOT EXISTS news_sends (
  id INTEGER PRIMARY KEY,
  email_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  sent INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS news_sends_time ON news_sends (created_at);
