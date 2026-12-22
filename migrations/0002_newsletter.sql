-- Migration 0002: Eigenständige Newsletter-Verwaltung (getrennt von Anmeldung 2027)
-- Strikte DSGVO-Datensparsamkeit + Double-Opt-In + Abmelde-/Löschlink.

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,

  email TEXT NOT NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL DEFAULT '',

  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'subscribed', 'unsubscribed')),
  verified_at TEXT,
  unsubscribed_at TEXT,

  verify_token_hash TEXT,
  verify_token_expires_at TEXT,
  unsubscribe_token_hash TEXT NOT NULL UNIQUE,

  privacy_acknowledged INTEGER NOT NULL DEFAULT 1 CHECK (privacy_acknowledged = 1),
  privacy_version TEXT NOT NULL,
  consent_at TEXT NOT NULL,

  mail_status TEXT NOT NULL DEFAULT 'not_sent' CHECK (mail_status IN ('not_sent', 'sent', 'failed', 'unconfigured')),
  mail_sent_at TEXT,
  last_mail_error TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_newsletter_status ON newsletter_subscribers(status);
CREATE INDEX IF NOT EXISTS idx_newsletter_verify_token ON newsletter_subscribers(verify_token_hash);
CREATE INDEX IF NOT EXISTS idx_newsletter_created_at ON newsletter_subscribers(created_at);

