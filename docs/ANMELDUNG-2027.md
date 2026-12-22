# Dokumentation: Anmeldeformular & Teilnehmerverwaltung Coexistence Walk 2027

Stand: 21.12.2026 · Version `2027.1`  
Öffentliche Route: `/anmeldung-2027` (`anmeldung-2027.html` & `anmeldung-2027/index.html`)  
Geschützter Administrationsbereich: `/admin-teilnehmer-2027` (`noindex, nofollow`, nicht in Sitemap, per `robots.txt` ausgeschlossen)

---

## 1. Technische Architektur

Die Implementierung nutzt vollständig die bestehende Architektur ohne zusätzliche Laufzeitabhängigkeiten:

- **Statischer Site-Generator (`tools/build.py` & `tools/publish.py`)**:
  - Erzeugt `/anmeldung-2027` und `/admin-teilnehmer-2027` im vorhandenen Designsystem (`Cormorant Garamond`, `DM Sans`, Farbvariablen aus `assets/2027/site.css`).
  - Synchronisiert bei jedem Build automatisch `functions/_lib/program-catalog.js` aus `data/program.json` und `data/event.json`, sodass Frontend und serverseitige API-Validierung exakt dieselben freigegebenen 2027-Programmpunkte verwenden.
  - Das bestehende Decap CMS unter `/admin/` sowie sämtliche Archiv- und Redaktionsseiten bleiben vollständig unberührt.
- **Serverless API (`functions/api/...` auf Cloudflare Pages Functions)**:
  - `GET /api/registration/config` – CSRF-Token-Vergabe, Turnstile-Konfiguration, Programm- & Echtzeit-Kapazitätsstatus
  - `POST /api/registration` – Neuanmeldung inkl. Validierung, Turnstile-Prüfung, Duplikatschutz, Nummernvergabe (`CW2027-0001`), Wartelistenprüfung, Verifizierungs-E-Mail und n8n-Webhook
  - `POST /api/registration/verify` – Double-Opt-In E-Mail-Verifizierung, finale Platz-/Wartelistenbestätigung und Versand der Anmeldebestätigung
  - `POST /api/registration/request-link` – Datenschutzkonformes Neuausstellen eines verlorenen Verwaltungs-/Verifizierungslinks (ohne E-Mail-Enumeration)
  - `GET | PATCH | DELETE /api/registration/manage` – Kontolose Selbstverwaltung über `X-Manage-Token` (Datenänderung, Einwilligungswiderruf mit Zeitstempel, DSGVO-Datenlöschung)
  - `POST /api/registration/cancel` – Selbststornierung inkl. automatischem Nachrücken von der Warteliste
  - `GET | POST | DELETE /api/admin/session` – Passwortgeschützte Admin-Authentifizierung (PBKDF2-SHA256, serverseitige Sitzungen, Brute-Force-Limitierung)
  - `GET /api/admin/registrations` – Suche, mehrdimensionale Filterung und Echtzeit-KPIs
  - `GET | PATCH | POST | DELETE /api/admin/registration` – Einzelverwaltung, Statusänderung, Check-in, interne Bemerkungen, E-Mail-Versand (Verifizierung, Bestätigung, Erinnerung, Sammel-Erinnerung), Kapazitätspflege und DSGVO-Löschung
  - `GET /api/admin/export` – Gefilterter CSV-Export (UTF-8 mit BOM, CSV-Formel-Injection-geschützt)
- **Datenbank (Cloudflare D1 / SQLite)**:
  - Vollständig parametrisierte Prepared Statements (`env.DB.prepare(...).bind(...)`).
  - Sicherheits- und Selbstverwaltungs-Tokens sowie Sitzungs-Tokens werden niemals im Klartext, sondern ausschließlich als `SHA-256`-Hash gespeichert.
  - Rate-Limiting speichert keine Klartext-IP-Adressen, sondern tagesrotierte kryptografische Hashes.

---

## 2. Datenbankanlage & Migrationen (Cloudflare D1)

1. **Cloudflare D1 Datenbank erstellen** (einmalig über Wrangler CLI oder im Cloudflare Dashboard):
   ```bash
   npx wrangler d1 create coexistence_walk_2027
   ```
2. **D1-Binding konfigurieren**:
   - Im Cloudflare Pages Projekt unter **Settings → Functions → D1 database bindings** (für *Preview* und *Production*):
     - Variable name: `DB`
     - D1 database: `coexistence_walk_2027`
   - Optional für lokale Wrangler-Nutzung: `wrangler.toml.example` nach `wrangler.toml` kopieren und die ausgegebene `database_id` eintragen.
3. **Datenbankmigrationen ausführen**:
   ```bash
   # Produktion (Remote D1):
   npx wrangler d1 execute coexistence_walk_2027 --remote --file=migrations/0001_registrations_2027.sql
   npx wrangler d1 execute coexistence_walk_2027 --remote --file=migrations/0002_newsletter.sql

   # Lokal (Wrangler D1 lokal):
   npx wrangler d1 execute coexistence_walk_2027 --local --file=migrations/0001_registrations_2027.sql
   npx wrangler d1 execute coexistence_walk_2027 --local --file=migrations/0002_newsletter.sql
   ```

---

## 3. Notwendige Umgebungsvariablen

Alle Geheimnisse werden ausschließlich in **Cloudflare Pages → Settings → Variables and Secrets** hinterlegt (niemals im Git-Repository speichern; Vorlage siehe `.env.example`):

| Variable | Pflicht | Beschreibung |
|---|---|---|
| `PUBLIC_BASE_URL` | Ja | Öffentliche Basis-URL ohne Schrägstrich am Ende, z. B. `https://www.coexistence-walk.de` |
| `SECURITY_SECRET` | Ja | Zufälliger 32-Byte-Hex-Schlüssel für HMAC-CSRF-Tokens und Rate-Limit-Salts (`openssl rand -hex 32`) |
| `TURNSTILE_SITE_KEY` | Ja | Öffentlicher Site-Key des Cloudflare-Turnstile-Widgets für `coexistence-walk.de` / `www.coexistence-walk.de` |
| `TURNSTILE_SECRET_KEY` | Ja | Geheimer Server-Key für die Turnstile-Verifizierung (`siteverify`) |
| `ADMIN_PASSWORD_HASH` | Ja | PBKDF2-SHA256-Hash für `/admin-teilnehmer-2027` (Erzeugung siehe Abschnitt 4) |
| `EMAIL_PROVIDER` | Ja | Transaktionaler E-Mail-Dienst: `brevo`, `resend` oder `webhook` |
| `EMAIL_FROM` | Ja | Absenderadresse (SPF/DKIM-verifiziert), z. B. `anmeldung@coexistence-walk.de` |
| `EMAIL_FROM_NAME` | Optional | Anzeigename des Absenders (Standard: `COEXISTENCE WALK 2027`) |
| `EMAIL_REPLY_TO` | Optional | Antwortadresse (Standard: `info@coexistence-walk.de`) |
| `BREVO_API_KEY` | Bei `brevo` | API-Schlüssel für Brevo Transactional SMTP API (`https://api.brevo.com/v3/smtp/email`) |
| `RESEND_API_KEY` | Bei `resend` | API-Schlüssel für Resend (`https://api.resend.com/emails`) |
| `EMAIL_WEBHOOK_URL` | Bei `webhook` | HTTPS-Endpunkt eines eigenen Mail-Relays (z. B. n8n-Mail-Workflow) |
| `EMAIL_WEBHOOK_SECRET` | Optional | Bearer-Token für `EMAIL_WEBHOOK_URL` |
| `CW2027_MAX_PARTICIPANTS` | Optional | Standard-Gesamtkapazität vor Warteliste (Standard: `120`; im Admin anpassbar) |
| `CW2027_MAX_DOGS` | Optional | Standard-Maximalkapazität für mitgebrachte Hunde (Standard: `25`; im Admin anpassbar) |
| `CW2027_WAITLIST_AUTOPROMOTE` | Optional | Automatisches Nachrücken von verifizierten Wartelistenplätzen bei Stornierung (`true` / `false`, Standard: `true`) |
| `CW2027_UNVERIFIED_TTL_HOURS` | Optional | Gültigkeitsdauer des E-Mail-Verifizierungslinks in Stunden (Standard: `48`) |
| `N8N_WEBHOOK_URL` | Optional | HTTPS-Webhook-URL einer n8n-Instanz für Anmeldeereignisse |
| `N8N_WEBHOOK_SECRET` | Optional | HMAC-SHA256-Geheimnis zur Signaturprüfung eingehender Webhooks in n8n |

---

## 4. Konfigurationsschritte

### 4.1 Admin-Passwort-Hash erzeugen
Das Passwort für `/admin-teilnehmer-2027` wird niemals im Klartext gespeichert. Hash lokal erzeugen:
```bash
node tools/hash-admin-password.mjs "EinSehrSicheresPasswortMindestens12Zeichen!"
```
Den ausgegebenen Wert (`pbkdf2_sha256$100000$...`) als Secret `ADMIN_PASSWORD_HASH` in Cloudflare Pages hinterlegen.

### 4.2 Cloudflare Turnstile einrichten
1. Im Cloudflare Dashboard unter **Turnstile → Add Widget** die Domains `coexistence-walk.de` und `www.coexistence-walk.de` eintragen (Modus: *Managed* oder *Non-Interactive*).
2. `Site Key` als `TURNSTILE_SITE_KEY` und `Secret Key` als `TURNSTILE_SECRET_KEY` speichern.
3. Das Turnstile-Skript wird datenschutzfreundlich ausschließlich auf `/anmeldung-2027` geladen. Ist `TURNSTILE_SECRET_KEY` nicht gesetzt, lehnt die API Anmeldungen sicher ab (*fail-closed*, keine vorgetäuschte Sicherheit).

### 4.3 n8n-Webhook-Anbindung (vorbereitet)
Sobald `N8N_WEBHOOK_URL` gesetzt ist, sendet das Backend bei folgenden Ereignissen einen `POST`-Request:
- `registration.created`
- `registration.verified`
- `registration.updated`
- `registration.cancelled`
- `registration.promoted` (Nachrücken von der Warteliste)
- `registration.checked_in`
- `registration.deleted` (enthält aus DSGVO-Gründen nur `registrationNumber`, keine personenbezogenen Daten)

**Signaturprüfung in n8n**:
- Header `X-CW-Webhook-Timestamp`: Unix-Zeitstempel
- Header `X-CW-Webhook-Signature`: `sha256=<hex>` über den String `<timestamp>.<rawJsonBody>` mit `N8N_WEBHOOK_SECRET`.

---

## 5. Build, lokaler Full-Stack-Test & Qualitätssicherung

```bash
# 1. Statische Seiten und _site-Ausgabe neu generieren
.venv/bin/python tools/publish.py

# 2. Automatisierte End-to-End-Prüfung (Statik, API, SQLite, E-Mail, Webhook, Sicherheit, DSGVO & Headless Chrome 320–1920 px)
node --experimental-websocket tools/test-registration-2027.mjs

# 3. Lokalen Full-Stack-Entwicklungsserver starten (optional für manuelle Vorschau)
ADMIN_DEV_PASSWORD="TestAdminPasswort2027!" node tools/dev-server.mjs
```

> **Freigabehinweis:** Vor einer Veröffentlichung auf `main` / Produktion müssen sämtliche Umgebungsvariablen in Cloudflare Pages gesetzt, die D1-Migration ausgeführt, die aktualisierten Rechtstexte (`Version 2027.1`) durch den Projektträger juristisch/redaktionell abgenommen und die ausdrückliche Freigabe erteilt sein.
