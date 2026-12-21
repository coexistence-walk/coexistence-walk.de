-- Migration 0001: Persistente Teilnehmerverwaltung Coexistence Walk 2027 (Cloudflare D1 / SQLite)
-- Strikte DSGVO-Datensparsamkeit: Keine Felder für Wohnort, Land, Organisation, Funktion,
-- Tätigkeit, Art der Teilnahme, fachlichen Hintergrund, Shuttle, Gepäck, Unterstützungsbedarf
-- oder sonstige öffentliche Freitext-Hinweise. Tokens werden ausschließlich als SHA-256-Hash gespeichert.

CREATE TABLE IF NOT EXISTS registration_sequence (
  event_year INTEGER PRIMARY KEY,
  last_number INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO registration_sequence (event_year, last_number) VALUES (2027, 0);

CREATE TABLE IF NOT EXISTS registrations (
  id TEXT PRIMARY KEY,
  registration_number TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,

  -- Persönliche Angaben
  salutation TEXT NOT NULL DEFAULT '' CHECK (salutation IN ('', 'Frau', 'Herr', 'Divers')),
  academic_title TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL,
  email_normalized TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',

  -- Veranstaltungsprogramm 2027
  participation_scope TEXT NOT NULL CHECK (participation_scope IN ('full', 'single_days')),
  selected_days_json TEXT NOT NULL,
  selected_items_json TEXT NOT NULL,

  -- Organisation und Anreise
  arrival_date TEXT NOT NULL DEFAULT '',
  departure_date TEXT NOT NULL DEFAULT '',
  travel_mode TEXT NOT NULL DEFAULT '' CHECK (travel_mode IN ('', 'pkw', 'bahn', 'fahrrad', 'zu_fuss', 'sonstiges')),
  carpool_interest INTEGER NOT NULL DEFAULT 0 CHECK (carpool_interest IN (0, 1)),
  brings_dog TEXT NOT NULL CHECK (brings_dog IN ('yes', 'no')),
  dog_count INTEGER NOT NULL DEFAULT 0 CHECK (
    (brings_dog = 'no' AND dog_count = 0) OR
    (brings_dog = 'yes' AND dog_count >= 1 AND dog_count <= 5)
  ),

  -- Anmelde-, Verifizierungs- und Teilnehmerstatus
  registration_status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (registration_status IN ('pending_verification', 'active', 'cancelled')),
  email_verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_verification_status IN ('pending', 'verified')),
  email_verified_at TEXT,
  verify_token_hash TEXT,
  verify_token_expires_at TEXT,
  manage_token_hash TEXT NOT NULL UNIQUE,

  participant_status TEXT NOT NULL DEFAULT 'eingegangen' CHECK (participant_status IN ('eingegangen', 'bestaetigt', 'warteliste', 'storniert')),
  waitlist_reason TEXT NOT NULL DEFAULT '',
  cancelled_at TEXT,

  -- Versandstatus für Verifizierungs-, Bestätigungs- und Erinnerungsmails
  verification_mail_status TEXT NOT NULL DEFAULT 'not_sent' CHECK (verification_mail_status IN ('not_sent', 'sent', 'failed', 'unconfigured')),
  verification_mail_sent_at TEXT,
  confirmation_mail_status TEXT NOT NULL DEFAULT 'not_sent' CHECK (confirmation_mail_status IN ('not_sent', 'sent', 'failed', 'unconfigured')),
  confirmation_mail_sent_at TEXT,
  reminder_mail_status TEXT NOT NULL DEFAULT 'not_sent' CHECK (reminder_mail_status IN ('not_sent', 'sent', 'failed', 'unconfigured')),
  reminder_mail_sent_at TEXT,
  last_mail_error TEXT NOT NULL DEFAULT '',

  -- Check-in und interne Verwaltung
  checkin_status TEXT NOT NULL DEFAULT 'ausstehend' CHECK (checkin_status IN ('ausstehend', 'eingecheckt', 'nicht_erschienen')),
  checked_in_at TEXT,
  internal_notes TEXT NOT NULL DEFAULT '',

  -- Rechtliches, Versionen und Einwilligungszeitstempel
  terms_accepted INTEGER NOT NULL DEFAULT 1 CHECK (terms_accepted = 1),
  terms_version TEXT NOT NULL,
  terms_accepted_at TEXT NOT NULL,
  privacy_acknowledged INTEGER NOT NULL DEFAULT 1 CHECK (privacy_acknowledged = 1),
  privacy_version TEXT NOT NULL,
  privacy_acknowledged_at TEXT NOT NULL,
  org_notes_acknowledged INTEGER NOT NULL DEFAULT 1 CHECK (org_notes_acknowledged = 1),
  org_notes_version TEXT NOT NULL,
  org_notes_acknowledged_at TEXT NOT NULL,

  consent_media INTEGER NOT NULL DEFAULT 0 CHECK (consent_media IN (0, 1)),
  consent_media_at TEXT,
  consent_media_updated_at TEXT,

  consent_newsletter INTEGER NOT NULL DEFAULT 0 CHECK (consent_newsletter IN (0, 1)),
  consent_newsletter_at TEXT,
  consent_newsletter_updated_at TEXT,

  -- n8n-Webhook-Protokollierung
  webhook_status TEXT NOT NULL DEFAULT 'disabled' CHECK (webhook_status IN ('disabled', 'sent', 'failed')),
  webhook_sent_at TEXT,
  last_webhook_error TEXT NOT NULL DEFAULT ''
);

-- Schutz vor Mehrfachanmeldungen mit derselben E-Mail-Adresse (solange nicht storniert)
CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_active_email
  ON registrations(email_normalized)
  WHERE participant_status != 'storniert';

CREATE INDEX IF NOT EXISTS idx_registrations_participant_status ON registrations(participant_status);
CREATE INDEX IF NOT EXISTS idx_registrations_verification_status ON registrations(email_verification_status);
CREATE INDEX IF NOT EXISTS idx_registrations_checkin_status ON registrations(checkin_status);
CREATE INDEX IF NOT EXISTS idx_registrations_created_at ON registrations(created_at);
CREATE INDEX IF NOT EXISTS idx_registrations_verify_token ON registrations(verify_token_hash);

-- Konfigurierbare Kapazitätsgrenzen (Gesamtveranstaltung, Hunde, einzelne Veranstaltungstage)
CREATE TABLE IF NOT EXISTS capacity_config (
  scope_key TEXT PRIMARY KEY,
  max_capacity INTEGER NOT NULL CHECK (max_capacity >= 0),
  updated_at TEXT NOT NULL
);

-- Serverseitige Admin-Sitzungen (nur SHA-256-Hash des Sitzungstokens)
CREATE TABLE IF NOT EXISTS admin_sessions (
  session_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at ON admin_sessions(expires_at);

-- Datenschutzfreundliches Rate-Limiting (nur gehashte Schlüssel, keine Klartext-IPs)
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL DEFAULT 0,
  reset_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits(reset_at);

-- Personenbezugsfreies Revisionsprotokoll (speichert keine Namen oder E-Mail-Adressen)
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  registration_number TEXT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_reg_num ON audit_logs(registration_number);

