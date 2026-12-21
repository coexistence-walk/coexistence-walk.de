#!/usr/bin/env -S node --experimental-websocket
/**
 * Vollständiger End-to-End-, Sicherheits-, Datenschutz-, E-Mail-, Datenbank- und Browser-Testlauf
 * für das Anmeldeformular Coexistence Walk 2027 (/anmeldung-2027 & /admin-teilnehmer-2027).
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createLocalD1Database } from './local-d1.mjs';
import { hashPasswordPbkdf2, generateSecureToken, hmacSha256Hex } from '../functions/_lib/security.js';
import { PROGRAM_CATALOG, BOOKABLE_ITEMS_BY_ID } from '../functions/_lib/program-catalog.js';

import * as regConfigFn from '../functions/api/registration/config.js';
import * as regCreateFn from '../functions/api/registration/index.js';
import * as regVerifyFn from '../functions/api/registration/verify.js';
import * as regRequestLinkFn from '../functions/api/registration/request-link.js';
import * as regManageFn from '../functions/api/registration/manage.js';
import * as regCancelFn from '../functions/api/registration/cancel.js';
import * as adminSessionFn from '../functions/api/admin/session.js';
import * as adminListFn from '../functions/api/admin/registrations.js';
import * as adminSingleFn from '../functions/api/admin/registration.js';
import * as adminExportFn from '../functions/api/admin/export.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const sentEmails = [];
const receivedWebhooks = [];
const VALID_TURNSTILE_TOKEN = 'test-turnstile-valid-token-1234567890';

// Lokaler Mock-Endpunkt für Turnstile siteverify, E-Mail-Webhook & n8n-Webhook
const mockUpstream = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    if (req.url === '/turnstile-verify') {
      const params = new URLSearchParams(body);
      const token = params.get('response');
      const secret = params.get('secret');
      const ok = secret === 'ts-secret-key-test' && token === VALID_TURNSTILE_TOKEN;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: ok, hostname: 'www.coexistence-walk.de' }));
      return;
    }
    if (req.url === '/mail-relay') {
      if (req.headers.authorization !== 'Bearer mail-relay-secret') {
        res.writeHead(401);
        res.end('Unauthorized');
        return;
      }
      sentEmails.push(JSON.parse(body));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.url === '/n8n-webhook') {
      receivedWebhooks.push({
        headers: req.headers,
        rawBody: body,
        json: JSON.parse(body)
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ received: true }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
});

await new Promise((resolve) => mockUpstream.listen(0, '127.0.0.1', resolve));
const upstreamPort = mockUpstream.address().port;
const upstreamBase = `http://127.0.0.1:${upstreamPort}`;

const ADMIN_PASS = 'AdminCoexistence2027!Stark';
const adminHash = await hashPasswordPbkdf2(ADMIN_PASS, generateSecureToken(16), 100000);
const db = createLocalD1Database(':memory:');

const env = {
  DB: db,
  PUBLIC_BASE_URL: 'https://www.coexistence-walk.de',
  SECURITY_SECRET: generateSecureToken(32),
  TURNSTILE_SITE_KEY: 'ts-site-key-test',
  TURNSTILE_SECRET_KEY: 'ts-secret-key-test',
  TURNSTILE_VERIFY_URL: `${upstreamBase}/turnstile-verify`,
  CW2027_MAX_PARTICIPANTS: '2', // Absichtlich 2, um Warteliste & Nachrücken real zu testen!
  CW2027_MAX_DOGS: '3',
  CW2027_WAITLIST_AUTOPROMOTE: 'true',
  CW2027_UNVERIFIED_TTL_HOURS: '48',
  EMAIL_PROVIDER: 'webhook',
  EMAIL_WEBHOOK_URL: `${upstreamBase}/mail-relay`,
  EMAIL_WEBHOOK_SECRET: 'mail-relay-secret',
  EMAIL_FROM: 'anmeldung@coexistence-walk.de',
  EMAIL_FROM_NAME: 'COEXISTENCE WALK 2027',
  EMAIL_REPLY_TO: 'info@coexistence-walk.de',
  N8N_WEBHOOK_URL: `${upstreamBase}/n8n-webhook`,
  N8N_WEBHOOK_SECRET: 'n8n-hmac-test-secret-2027',
  ADMIN_PASSWORD_HASH: adminHash
};

const ROUTES = {
  'GET /api/registration/config': regConfigFn.onRequestGet,
  'POST /api/registration': regCreateFn.onRequestPost,
  'POST /api/registration/verify': regVerifyFn.onRequestPost,
  'POST /api/registration/request-link': regRequestLinkFn.onRequestPost,
  'GET /api/registration/manage': regManageFn.onRequestGet,
  'PATCH /api/registration/manage': regManageFn.onRequestPatch,
  'DELETE /api/registration/manage': regManageFn.onRequestDelete,
  'POST /api/registration/cancel': regCancelFn.onRequestPost,
  'GET /api/admin/session': adminSessionFn.onRequestGet,
  'POST /api/admin/session': adminSessionFn.onRequestPost,
  'DELETE /api/admin/session': adminSessionFn.onRequestDelete,
  'GET /api/admin/registrations': adminListFn.onRequestGet,
  'GET /api/admin/registration': adminSingleFn.onRequestGet,
  'PATCH /api/admin/registration': adminSingleFn.onRequestPatch,
  'POST /api/admin/registration': adminSingleFn.onRequestPost,
  'DELETE /api/admin/registration': adminSingleFn.onRequestDelete,
  'GET /api/admin/export': adminExportFn.onRequestGet
};

function createSessionJar() {
  const cookies = new Map();
  let csrfToken = '';
  return {
    cookies,
    get csrfToken() { return csrfToken; },
    set csrfToken(v) { csrfToken = v; },
    cookieHeader() {
      return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    ingestResponse(res) {
      const setCookies = typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
      for (const sc of setCookies) {
        const firstPart = sc.split(';')[0];
        const eq = firstPart.indexOf('=');
        if (eq > 0) {
          const name = firstPart.slice(0, eq).trim();
          const val = firstPart.slice(eq + 1).trim();
          if (!val || sc.includes('Max-Age=0')) cookies.delete(name);
          else cookies.set(name, val);
        }
      }
    }
  };
}

async function callApi(jar, method, urlPath, body = null, extraHeaders = {}, overrideOrigin = 'https://www.coexistence-walk.de', ip = '198.51.100.10') {
  const url = `https://www.coexistence-walk.de${urlPath}`;
  const key = `${method} ${urlPath.split('?')[0]}`;
  const handler = ROUTES[key];
  assert(handler, `No route handler for ${key}`);

  const headers = new Headers({
    'CF-Connecting-IP': ip,
    ...extraHeaders
  });
  if (overrideOrigin !== null) {
    headers.set('Origin', overrideOrigin);
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'CW2027');
  }
  const cookieStr = jar.cookieHeader();
  if (cookieStr) headers.set('Cookie', cookieStr);
  if (jar.csrfToken && method !== 'GET' && !headers.has('X-CSRF-Token')) {
    headers.set('X-CSRF-Token', jar.csrfToken);
  }

  let reqInit = { method, headers };
  if (body !== null) {
    headers.set('Content-Type', 'application/json');
    reqInit.body = typeof body === 'string' ? body : JSON.stringify(body);
  }

  const req = new Request(url, reqInit);
  const res = await handler({ request: req, env });
  jar.ingestResponse(res);

  const ct = res.headers.get('content-type') || '';
  let data;
  let rawBytes = null;
  if (ct.includes('application/json')) {
    data = await res.json();
  } else {
    const buf = new Uint8Array(await res.arrayBuffer());
    rawBytes = buf;
    data = new TextDecoder('utf-8', { ignoreBOM: true }).decode(buf);
  }
  if (data && typeof data === 'object' && data.csrfToken) {
    jar.csrfToken = data.csrfToken;
  }
  return { status: res.status, headers: res.headers, data, rawBytes };
}

console.log('1. Prüfe statisches HTML, Datensparsamkeit, Einwilligungen & Verlinkungen...');
{
  const regHtml = fs.readFileSync(path.join(ROOT, '_site', 'anmeldung-2027.html'), 'utf8');
  const regCleanHtml = fs.readFileSync(path.join(ROOT, '_site', 'anmeldung-2027', 'index.html'), 'utf8');
  assert(regHtml.includes('id="cw2027-form"'), 'Formular fehlt in anmeldung-2027.html');
  assert(regCleanHtml.includes('href="/assets/2027/site.css"'), 'Root-relative Assets fehlen in /anmeldung-2027/index.html');

  // Keine vorausgewählten Checkboxen oder Radios!
  const checkedInputs = regHtml.match(/<input\b[^>]*\bchecked\b[^>]*>/gi);
  assert.equal(checkedInputs, null, `Vorausgewählte Felder gefunden: ${checkedInputs}`);

  // Alle Pflicht-Rechtstexte verlinkt
  assert(regHtml.includes('href="teilnahmebedingungen.html"'), 'Link zu Teilnahmebedingungen fehlt');
  assert(regHtml.includes('href="datenschutz.html#anmeldung-2027"'), 'Link zu Datenschutzhinweisen fehlt');
  assert(regHtml.includes('href="teilnahmebedingungen.html#teilnahmehinweise"'), 'Link zu Teilnahmehinweisen fehlt');

  // Keine verbotenen Felder im HTML!
  for (const forbidden of [
    'name="wohnort"', 'name="city"', 'name="land"', 'name="country"',
    'name="organisation"', 'name="verein"', 'name="institution"', 'name="funktion"',
    'name="taetigkeit"', 'name="shuttle"', 'name="gepaeck"', 'name="unterstuetzung"',
    'Wohnort', 'Postleitzahl', 'Gepäcktransfer', 'Shuttle-Service', 'Unterstützungsbedarf', 'Fachlicher Hintergrund'
  ]) {
    assert(!regHtml.includes(forbidden), `Verbotenes Feld/Label im Formular gefunden: ${forbidden}`);
  }

  // Alle 26 öffentlich buchbaren Programmpunkte vorhanden, die 2 internen/organisatorischen NICHT als Checkbox!
  for (const id of BOOKABLE_ITEMS_BY_ID.keys()) {
    assert(regHtml.includes(`value="${id}"`), `Buchbarer Programmpunkt ${id} fehlt im HTML`);
  }
  assert(!regHtml.includes('value="2027-06-11-anreise"'), 'Nicht öffentlich buchbarer Punkt darf keine Checkbox sein');
  assert(!regHtml.includes('value="2027-06-18-abreise"'), 'Abreise darf keine Buchungs-Checkbox sein');

  // Navigation und Sitemap prüfen
  const indexHtml = fs.readFileSync(path.join(ROOT, '_site', 'index.html'), 'utf8');
  assert(indexHtml.includes('href="/anmeldung-2027"'), 'Startseite verlinkt nicht auf /anmeldung-2027');
  const sitemapXml = fs.readFileSync(path.join(ROOT, '_site', 'sitemap.xml'), 'utf8');
  assert(sitemapXml.includes('https://www.coexistence-walk.de/anmeldung-2027'), '/anmeldung-2027 fehlt in sitemap.xml');
  assert(!sitemapXml.includes('admin-teilnehmer-2027'), 'Admin-Seite darf nicht in sitemap.xml stehen');
  const robotsTxt = fs.readFileSync(path.join(ROOT, '_site', 'robots.txt'), 'utf8');
  assert(robotsTxt.includes('Disallow: /admin-teilnehmer-2027'), 'Admin-Seite fehlt in robots.txt Disallow');
  assert(fs.existsSync(path.join(ROOT, '_site', 'admin', 'index.html')), 'Bestehendes Decap CMS /admin/ muss erhalten bleiben');
}

console.log('2. Prüfe CSRF-, Origin-, XSS-, Turnstile- und Verbotsfeld-Schutz...');
{
  const jar = createSessionJar();
  const cfg = await callApi(jar, 'GET', '/api/registration/config');
  assert.equal(cfg.status, 200);
  assert.equal(cfg.data.availability.totalMax, 2);

  // CSRF-Schutz: falsche Origin
  const badOrigin = await callApi(jar, 'POST', '/api/registration', {}, {}, 'https://attacker.example');
  assert.equal(badOrigin.status, 403);

  // CSRF-Schutz: fehlendes CSRF-Token
  const noCsrfJar = createSessionJar();
  const noCsrf = await callApi(noCsrfJar, 'POST', '/api/registration', {});
  assert.equal(noCsrf.status, 403);

  // Verbotenes Feld (Datensparsamkeit) wird serverseitig strikt abgewiesen
  const forbiddenPayload = await callApi(jar, 'POST', '/api/registration', {
    firstName: 'Max',
    lastName: 'Mustermann',
    email: 'max@example.org',
    wohnort: 'Köln',
    participationScope: 'full',
    bringsDog: 'no',
    acceptedTerms: true,
    acknowledgedPrivacy: true,
    acknowledgedOrgNotes: true,
    turnstileToken: VALID_TURNSTILE_TOKEN
  });
  assert.equal(forbiddenPayload.status, 422);
  assert(forbiddenPayload.data.errors.wohnort);

  // XSS-Versuch im Namen wird abgewiesen
  const xssRes = await callApi(jar, 'POST', '/api/registration', {
    firstName: '<script>alert(1)</script>',
    lastName: 'Test',
    email: 'xss@example.org',
    participationScope: 'full',
    bringsDog: 'no',
    acceptedTerms: true,
    acknowledgedPrivacy: true,
    acknowledgedOrgNotes: true,
    turnstileToken: VALID_TURNSTILE_TOKEN
  });
  assert.equal(xssRes.status, 422);
  assert(xssRes.data.errors.firstName);

  // Bedingtes Pflichtfeld Hund: bringsDog='yes' ohne dogCount -> 422
  const dogErr = await callApi(jar, 'POST', '/api/registration', {
    firstName: 'Julia',
    lastName: 'Berg',
    email: 'julia@example.org',
    participationScope: 'full',
    bringsDog: 'yes',
    dogCount: 0,
    acceptedTerms: true,
    acknowledgedPrivacy: true,
    acknowledgedOrgNotes: true,
    turnstileToken: VALID_TURNSTILE_TOKEN
  });
  assert.equal(dogErr.status, 422);
  assert(dogErr.data.errors.dogCount);

  // Fehlender Turnstile-Token -> 400
  const badTs = await callApi(jar, 'POST', '/api/registration', {
    firstName: 'Julia',
    lastName: 'Berg',
    email: 'julia@example.org',
    participationScope: 'full',
    bringsDog: 'no',
    acceptedTerms: true,
    acknowledgedPrivacy: true,
    acknowledgedOrgNotes: true,
    turnstileToken: 'wrong-token-value'
  });
  assert.equal(badTs.status, 400);
}

console.log('3. Prüfe vollständigen Anmelde-, Verifizierungs-, Duplikatschutz-, Wartelisten- und Nachrück-Zyklus...');
let p1ManageToken = '';
let p2ManageToken = '';
let p3ManageToken = '';

{
  // Teilnehmerin 1: Gesamte Veranstaltung + 1 Hund + Fotoeinwilligung
  const jar1 = createSessionJar();
  await callApi(jar1, 'GET', '/api/registration/config', null, {}, 'https://www.coexistence-walk.de', '198.51.100.21');
  const reg1 = await callApi(jar1, 'POST', '/api/registration', {
    salutation: 'Frau',
    academicTitle: 'Dr.',
    firstName: 'Anna',
    lastName: 'Eifel',
    email: 'Anna.Eifel@example.org',
    phone: '+49 170 1234567',
    participationScope: 'full',
    selectedDays: PROGRAM_CATALOG.days.map((d) => d.date),
    selectedItems: [...BOOKABLE_ITEMS_BY_ID.keys()],
    arrivalDate: '2027-06-11',
    departureDate: '2027-06-18',
    travelMode: 'bahn',
    carpoolInterest: false,
    bringsDog: 'yes',
    dogCount: 1,
    acceptedTerms: true,
    acknowledgedPrivacy: true,
    acknowledgedOrgNotes: true,
    consentMedia: true,
    consentNewsletter: false,
    turnstileToken: VALID_TURNSTILE_TOKEN
  }, {}, 'https://www.coexistence-walk.de', '198.51.100.21');

  assert.equal(reg1.status, 201);
  assert.equal(reg1.data.registration.registrationNumber, 'CW2027-0001');
  assert.equal(reg1.data.registration.participantStatus, 'eingegangen');
  assert.equal(reg1.data.registration.emailVerificationStatus, 'pending');
  assert.equal(reg1.data.registration.termsVersion, '2027.1');
  assert.equal(reg1.data.registration.privacyVersion, '2027.1');
  assert(reg1.data.registration.consentMediaAt, 'Zeitstempel Fotoeinwilligung muss gesetzt sein');
  assert.equal(reg1.data.registration.consentNewsletterAt, null);
  assert.equal(reg1.data.mailDispatched, true);

  // Prüfe in SQLite: Klartext-Tokens dürfen NICHT in der Datenbank stehen!
  const mail1 = sentEmails[sentEmails.length - 1];
  const verifyMatch1 = mail1.text.match(/aktion=verifizieren&token=([0-9a-f]{64})/);
  const manageMatch1 = mail1.text.match(/aktion=verwalten&token=([0-9a-f]{64})/);
  assert(verifyMatch1 && manageMatch1, 'Verifizierungs- und Verwaltungslinks müssen in der E-Mail enthalten sein');
  const p1VerifyToken = verifyMatch1[1];
  p1ManageToken = manageMatch1[1];

  const rawDbRow1 = (await db._queryRaw('SELECT * FROM registrations WHERE registration_number = ?', ['CW2027-0001']))[0];
  assert.notEqual(rawDbRow1.verify_token_hash, p1VerifyToken, 'Verify-Token muss gehasht gespeichert sein');
  assert.notEqual(rawDbRow1.manage_token_hash, p1ManageToken, 'Manage-Token muss gehasht gespeichert sein');

  // Prüfe HMAC-Signatur des n8n-Webhooks
  assert.equal(receivedWebhooks.length, 1);
  const wh1 = receivedWebhooks[0];
  assert.equal(wh1.json.event, 'registration.created');
  const expectedHmac = 'sha256=' + await hmacSha256Hex(env.N8N_WEBHOOK_SECRET, `${wh1.headers['x-cw-webhook-timestamp']}.${wh1.rawBody}`);
  assert.equal(wh1.headers['x-cw-webhook-signature'], expectedHmac, 'n8n HMAC-Signatur muss übereinstimmen');

  // Mehrfachanmeldung mit derselben E-Mail (auch andere Groß-/Kleinschreibung) wird mit 409 blockiert
  const dup = await callApi(jar1, 'POST', '/api/registration', {
    firstName: 'Anna',
    lastName: 'Eifel',
    email: 'anna.eifel@EXAMPLE.org',
    participationScope: 'full',
    bringsDog: 'no',
    acceptedTerms: true,
    acknowledgedPrivacy: true,
    acknowledgedOrgNotes: true,
    turnstileToken: VALID_TURNSTILE_TOKEN
  }, {}, 'https://www.coexistence-walk.de', '198.51.100.21');
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'DUPLICATE_REGISTRATION');

  // E-Mail-Verifizierung für CW2027-0001 -> Status wechselt auf 'bestaetigt' + Bestätigungsmail wird versendet
  const ver1 = await callApi(jar1, 'POST', '/api/registration/verify', { token: p1VerifyToken }, {}, 'https://www.coexistence-walk.de', '198.51.100.21');
  assert.equal(ver1.status, 200);
  assert.equal(ver1.data.registration.participantStatus, 'bestaetigt');
  assert.equal(ver1.data.registration.emailVerificationStatus, 'verified');
  assert(sentEmails[sentEmails.length - 1].subject.includes('Anmeldebestätigung'));

  // Teilnehmer 2: Einzelne Tage (Exkursionen 14.06. & 16.06.) -> füllt Platz 2 von 2
  const jar2 = createSessionJar();
  await callApi(jar2, 'GET', '/api/registration/config', null, {}, 'https://www.coexistence-walk.de', '198.51.100.22');
  const reg2 = await callApi(jar2, 'POST', '/api/registration', {
    salutation: 'Herr',
    firstName: 'Lukas',
    lastName: 'Wald',
    email: 'lukas.wald@example.org',
    participationScope: 'single_days',
    selectedDays: ['2027-06-14', '2027-06-16'],
    selectedItems: ['2027-06-14-exkursion', '2027-06-16-exkursion', '2027-06-16-lagerfeuer'],
    travelMode: 'pkw',
    carpoolInterest: true,
    bringsDog: 'no',
    dogCount: 0,
    acceptedTerms: true,
    acknowledgedPrivacy: true,
    acknowledgedOrgNotes: true,
    consentMedia: false,
    consentNewsletter: true,
    turnstileToken: VALID_TURNSTILE_TOKEN
  }, {}, 'https://www.coexistence-walk.de', '198.51.100.22');
  assert.equal(reg2.status, 201);
  assert.equal(reg2.data.registration.registrationNumber, 'CW2027-0002');
  const mail2 = sentEmails[sentEmails.length - 1];
  const p2VerifyToken = mail2.text.match(/aktion=verifizieren&token=([0-9a-f]{64})/)[1];
  p2ManageToken = mail2.text.match(/aktion=verwalten&token=([0-9a-f]{64})/)[1];
  const ver2 = await callApi(jar2, 'POST', '/api/registration/verify', { token: p2VerifyToken }, {}, 'https://www.coexistence-walk.de', '198.51.100.22');
  assert.equal(ver2.data.registration.participantStatus, 'bestaetigt');

  // Teilnehmerin 3: Kapazität (2/2) erreicht -> Automatische Warteliste!
  const jar3 = createSessionJar();
  const cfgFull = await callApi(jar3, 'GET', '/api/registration/config', null, {}, 'https://www.coexistence-walk.de', '198.51.100.23');
  assert.equal(cfgFull.data.availability.isEventFull, true);
  assert.equal(cfgFull.data.availability.totalRemaining, 0);

  const reg3 = await callApi(jar3, 'POST', '/api/registration', {
    firstName: 'Miriam',
    lastName: 'Bach',
    email: 'miriam.bach@example.org',
    participationScope: 'single_days',
    selectedDays: ['2027-06-12'],
    selectedItems: ['2027-06-12-vernissage', '2027-06-12-publikumsdiskussion'],
    bringsDog: 'no',
    acceptedTerms: true,
    acknowledgedPrivacy: true,
    acknowledgedOrgNotes: true,
    turnstileToken: VALID_TURNSTILE_TOKEN
  }, {}, 'https://www.coexistence-walk.de', '198.51.100.23');
  assert.equal(reg3.status, 201);
  assert.equal(reg3.data.registration.registrationNumber, 'CW2027-0003');
  assert.equal(reg3.data.registration.participantStatus, 'warteliste');
  assert(reg3.data.registration.waitlistReason.includes('Gesamtkapazität'));

  const mail3 = sentEmails[sentEmails.length - 1];
  const p3VerifyToken = mail3.text.match(/aktion=verifizieren&token=([0-9a-f]{64})/)[1];
  p3ManageToken = mail3.text.match(/aktion=verwalten&token=([0-9a-f]{64})/)[1];

  const ver3 = await callApi(jar3, 'POST', '/api/registration/verify', { token: p3VerifyToken }, {}, 'https://www.coexistence-walk.de', '198.51.100.23');
  assert.equal(ver3.status, 200);
  assert.equal(ver3.data.registration.participantStatus, 'warteliste');
  assert(sentEmails[sentEmails.length - 1].subject.includes('Wartelisten-Bestätigung'));

  // Selbstverwaltung Teilnehmerin 1: Daten ändern + Fotoeinwilligung widerrufen
  const upd1 = await callApi(jar1, 'PATCH', '/api/registration/manage', {
    salutation: 'Frau',
    academicTitle: 'Dr.',
    firstName: 'Anna',
    lastName: 'Eifel',
    phone: '+49 170 9999999',
    participationScope: 'full',
    selectedDays: PROGRAM_CATALOG.days.map((d) => d.date),
    selectedItems: [...BOOKABLE_ITEMS_BY_ID.keys()],
    arrivalDate: '2027-06-11',
    departureDate: '2027-06-18',
    travelMode: 'bahn',
    carpoolInterest: true,
    bringsDog: 'yes',
    dogCount: 2,
    consentMedia: false, // Widerruf!
    consentNewsletter: true // Neu erteilt!
  }, { 'X-Manage-Token': p1ManageToken }, 'https://www.coexistence-walk.de', '198.51.100.21');
  assert.equal(upd1.status, 200);
  assert.equal(upd1.data.registration.dogCount, 2);
  assert.equal(upd1.data.registration.consentMedia, false);
  assert.equal(upd1.data.registration.consentMediaAt, null);
  assert(upd1.data.registration.consentNewsletterAt, 'Newsletter-Zeitstempel nach Erteilung gesetzt');

  // Selbstverwaltung Teilnehmer 2: Stornierung -> Teilnehmerin 3 rückt automatisch von Warteliste auf 'bestaetigt' nach!
  const cancel2 = await callApi(jar2, 'POST', '/api/registration/cancel', {}, { 'X-Manage-Token': p2ManageToken }, 'https://www.coexistence-walk.de', '198.51.100.22');
  assert.equal(cancel2.status, 200);
  assert.equal(cancel2.data.registration.participantStatus, 'storniert');

  const check3 = await callApi(jar3, 'GET', '/api/registration/manage', null, { 'X-Manage-Token': p3ManageToken }, 'https://www.coexistence-walk.de', '198.51.100.23');
  assert.equal(check3.status, 200);
  assert.equal(check3.data.registration.participantStatus, 'bestaetigt', 'CW2027-0003 muss automatisch von Warteliste nachgerückt sein');
  assert(sentEmails.some((m) => m.to.email === 'miriam.bach@example.org' && m.subject.includes('Platz frei')));
}

console.log('4. Prüfe geschützten Administrationsbereich, SQLi-Sicherheit, Check-in, Erinnerungsmails & CSV-Export...');
{
  const anonJar = createSessionJar();
  const unauthList = await callApi(anonJar, 'GET', '/api/admin/registrations');
  assert.equal(unauthList.status, 401);
  const unauthCsv = await callApi(anonJar, 'GET', '/api/admin/export');
  assert.equal(unauthCsv.status, 401);

  const adminJar = createSessionJar();
  await callApi(adminJar, 'GET', '/api/admin/session', null, {}, 'https://www.coexistence-walk.de', '198.51.100.99');

  const wrongLogin = await callApi(adminJar, 'POST', '/api/admin/session', { password: 'FalschesPasswort123!' }, {}, 'https://www.coexistence-walk.de', '198.51.100.99');
  assert.equal(wrongLogin.status, 401);

  const goodLogin = await callApi(adminJar, 'POST', '/api/admin/session', { password: ADMIN_PASS }, {}, 'https://www.coexistence-walk.de', '198.51.100.99');
  assert.equal(goodLogin.status, 200);
  assert.equal(goodLogin.data.authenticated, true);

  const listAll = await callApi(adminJar, 'GET', '/api/admin/registrations');
  assert.equal(listAll.status, 200);
  assert.equal(listAll.data.stats.total, 3);
  assert.equal(listAll.data.stats.confirmed, 2);
  assert.equal(listAll.data.stats.cancelled, 1);

  // SQL-Injection-Versuch in der Admin-Suche bleibt wirkungslos
  const sqliSearch = await callApi(adminJar, 'GET', `/api/admin/registrations?q=${encodeURIComponent("' OR '1'='1' -- %_")}`);
  assert.equal(sqliSearch.status, 200);
  assert.equal(sqliSearch.data.items.length, 0);

  // Gezielte Suche & Filterung
  const filterDog = await callApi(adminJar, 'GET', '/api/admin/registrations?dog=yes&status=bestaetigt');
  assert.equal(filterDog.data.items.length, 1);
  assert.equal(filterDog.data.items[0].registrationNumber, 'CW2027-0001');
  const p1Id = filterDog.data.items[0].id;

  // Check-in & interne Bemerkungen (inkl. CSV-Formel-Injection-Teststring!) speichern
  const patchAdmin = await callApi(adminJar, 'PATCH', '/api/admin/registration', {
    id: p1Id,
    checkinStatus: 'eingecheckt',
    internalNotes: '=CMD|\' /C calc\'!A0 Geprüfter Hundehaftpflichtnachweis vor Ort'
  });
  assert.equal(patchAdmin.status, 200);
  assert.equal(patchAdmin.data.registration.checkinStatus, 'eingecheckt');
  assert(patchAdmin.data.registration.checkedInAt);

  // Interne Bemerkungen dürfen NICHT im öffentlichen Selbstverwaltungs-Endpunkt auftauchen!
  const selfView1 = await callApi(createSessionJar(), 'GET', '/api/registration/manage', null, { 'X-Manage-Token': p1ManageToken });
  assert.equal(selfView1.data.registration.internalNotes, undefined);

  // Sammel-Erinnerungsmails versenden
  const bulkRem = await callApi(adminJar, 'POST', '/api/admin/registration', { action: 'send_bulk_reminders' });
  assert.equal(bulkRem.status, 200);
  assert.equal(bulkRem.data.sent, 2);

  // CSV-Export inkl. Schutz vor Formel-Injection prüfen
  const csvRes = await callApi(adminJar, 'GET', '/api/admin/export');
  assert.equal(csvRes.status, 200);
  assert(csvRes.data.startsWith('\uFEFFAnmeldenummer;Anmeldedatum;'));
  assert(csvRes.data.includes("'=CMD|"), 'CSV-Formel-Injection muss durch führendes Hochkomma entschärft sein');
  assert(csvRes.data.includes('CW2027-0001'));

  // DSGVO-Selbstlöschung durch Teilnehmerin 3 + Prüfung der fortlaufenden Nummerierung (CW2027-0004)
  const delJar = createSessionJar();
  await callApi(delJar, 'GET', '/api/registration/config', null, {}, 'https://www.coexistence-walk.de', '198.51.100.44');
  const gdprDel = await callApi(delJar, 'DELETE', '/api/registration/manage', null, { 'X-Manage-Token': p3ManageToken }, 'https://www.coexistence-walk.de', '198.51.100.44');
  assert.equal(gdprDel.status, 200);
  const deletedRows = await db._queryRaw('SELECT * FROM registrations WHERE registration_number = ?', ['CW2027-0003']);
  assert.equal(deletedRows.length, 0, 'Gelöschter Datensatz darf nicht mehr in der Tabelle registrations existieren');

  // Nächste Anmeldung erhält CW2027-0004 (keine Wiederverwendung gelöschter Nummern)
  const reg4 = await callApi(delJar, 'POST', '/api/registration', {
    firstName: 'Stefan',
    lastName: 'Kiefer',
    email: 'stefan.kiefer@example.org',
    participationScope: 'single_days',
    selectedDays: ['2027-06-15'],
    selectedItems: ['2027-06-15-expertenvortraege'],
    bringsDog: 'no',
    acceptedTerms: true,
    acknowledgedPrivacy: true,
    acknowledgedOrgNotes: true,
    turnstileToken: VALID_TURNSTILE_TOKEN
  }, {}, 'https://www.coexistence-walk.de', '198.51.100.44');
  assert.equal(reg4.status, 201);
  assert.equal(reg4.data.registration.registrationNumber, 'CW2027-0004');
}

console.log('5. Prüfe Responsivität (320–1920 px), Header-Layout & bedingte Formularfelder im echten Headless Chrome...');
{
  // Statische Test-HTML mit eingebetteten lokalen CSS/JS/Fonts für Chrome CDP erzeugen
  async function runChromeDomChecks() {
    const port = 9222 + Math.floor(Math.random() * 500);
    const userDataDir = `/tmp/cw2027-chrome-${process.pid}`;
    const chrome = spawn('/usr/bin/google-chrome', [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank'
    ], { stdio: 'ignore' });

    try {
      // Warte auf DevTools-Endpunkt
      let targets = null;
      for (let i = 0; i < 40; i++) {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/json/list`);
          if (r.ok) {
            targets = await r.json();
            if (targets.length > 0) break;
          }
        } catch {
          // wait
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      assert(targets && targets[0]?.webSocketDebuggerUrl, 'Chrome DevTools nicht erreichbar');

      const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
      await new Promise((resolve, reject) => {
        ws.addEventListener('open', resolve, { once: true });
        ws.addEventListener('error', reject, { once: true });
      });

      let msgId = 1;
      const waiters = new Map();
      const exceptions = [];

      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.method === 'Runtime.exceptionThrown') {
          exceptions.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'JS Exception');
        }
        if (msg.id && waiters.has(msg.id)) {
          const w = waiters.get(msg.id);
          waiters.delete(msg.id);
          if (msg.error) w.reject(new Error(msg.error.message));
          else w.resolve(msg.result);
        }
      });

      function cdp(method, params = {}) {
        return new Promise((resolve, reject) => {
          const id = msgId++;
          waiters.set(id, { resolve, reject });
          ws.send(JSON.stringify({ id, method, params }));
        });
      }

      await cdp('Page.enable');
      await cdp('Runtime.enable');

      const siteCss = fs.readFileSync(path.join(ROOT, '_site', 'assets', '2027', 'site.css'), 'utf8');
      const siteJs = fs.readFileSync(path.join(ROOT, '_site', 'assets', '2027', 'site.js'), 'utf8');
      const regJs = fs.readFileSync(path.join(ROOT, '_site', 'assets', '2027', 'registration.js'), 'utf8');
      const adminJs = fs.readFileSync(path.join(ROOT, '_site', 'assets', '2027', 'admin-registrations.js'), 'utf8');

      function prepareInlineHtml(filename) {
        let html = fs.readFileSync(path.join(ROOT, '_site', filename), 'utf8');
        html = html
          .replace('<link href="fonts/fonts.css" rel="stylesheet"/>', '')
          .replace('<link rel="stylesheet" href="fonts/fonts.css">', '')
          .replace(/<link[^>]*site\.css[^>]*>/, () => `<style>${siteCss}</style>`)
          .replace(/<script[^>]*site\.js[^>]*><\/script>/, () => `<script>${siteJs}</script>`)
          .replace(/<script[^>]*registration\.js[^>]*><\/script>/, () => `<script>${regJs}</script>`)
          .replace(/<script[^>]*admin-registrations\.js[^>]*><\/script>/, () => `<script>${adminJs}</script>`)
          .replace(/\bsrc="(?:assets|images)\/[^"]*"/g, 'src="data:image/gif;base64,R0lGODlhAQABAAAAACw="')
          .replace(/\bposter="[^"]*"/g, '')
          .replace(/\bsrcset="[^"]*"/g, '')
          .replace(/<source\b[^>]*>/g, '');
        return html;
      }

      const pagesToCheck = ['index.html', 'anmeldung-2027.html', 'admin-teilnehmer-2027.html', 'programm-2027.html', 'teilnahme-2027.html'];
      const widths = [320, 375, 390, 768, 1024, 1101, 1280, 1440, 1920];
      ws.close();

      for (const fn of pagesToCheck) {
        const newTabRes = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
        const tabInfo = await newTabRes.json();
        const pageWs = new WebSocket(tabInfo.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          pageWs.addEventListener('open', resolve, { once: true });
          pageWs.addEventListener('error', reject, { once: true });
        });

        let pId = 1;
        const pWaiters = new Map();
        pageWs.addEventListener('message', (ev) => {
          const msg = JSON.parse(String(ev.data));
          if (msg.method === 'Runtime.exceptionThrown') {
            exceptions.push(`${fn}: ${msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'JS Exception'}`);
          }
          if (msg.id && pWaiters.has(msg.id)) {
            const w = pWaiters.get(msg.id);
            pWaiters.delete(msg.id);
            if (msg.error) w.reject(new Error(msg.error.message));
            else w.resolve(msg.result);
          }
        });
        const pCdp = (method, params = {}) => new Promise((resolve, reject) => {
          const id = pId++;
          pWaiters.set(id, { resolve, reject });
          pageWs.send(JSON.stringify({ id, method, params }));
        });

        await pCdp('Page.enable');
        await pCdp('Runtime.enable');
        const frameTree = await pCdp('Page.getFrameTree');
        await pCdp('Page.setDocumentContent', {
          frameId: frameTree.frameTree.frame.id,
          html: prepareInlineHtml(fn)
        });
        await new Promise((r) => setTimeout(r, 120));

        await pCdp('Runtime.evaluate', {
          expression: `document.getElementById('cb-reject-btn')?.click(); true;`
        });

        for (const w of widths) {
          await pCdp('Emulation.setDeviceMetricsOverride', {
            width: w,
            height: 900,
            deviceScaleFactor: 1,
            mobile: w < 768
          });
          await new Promise((r) => setTimeout(r, 35));

          const layoutCheck = await pCdp('Runtime.evaluate', {
            returnByValue: true,
            expression: `(() => {
              const overflow = document.documentElement.scrollWidth - window.innerWidth;
              const h = document.getElementById('navbar');
              const logo = h?.querySelector('.brand')?.getBoundingClientRect();
              const nav = h?.querySelector('.nav-links')?.getBoundingClientRect();
              const navOverlap = (window.innerWidth > 1100 && logo && nav) ? (nav.left < logo.right - 1) : false;
              return { overflow, navOverlap };
            })()`
          });

          const { overflow, navOverlap } = layoutCheck.result.value;
          assert(overflow <= 1, `Horizontaler Überlauf (${overflow}px) auf ${fn} bei ${w}px`);
          assert(!navOverlap, `Header-Navigation überlappt Logo auf ${fn} bei ${w}px`);
        }

        if (fn === 'anmeldung-2027.html') {
          const domTest = await pCdp('Runtime.evaluate', {
            returnByValue: true,
            expression: `(() => {
              const dogGroup = document.getElementById('dog-count-group');
              const dogInput = document.getElementById('reg-dog-count');
              const initialHidden = dogGroup.hidden && dogInput.disabled && !dogInput.required;

              document.getElementById('dog-yes').click();
              const shownOnYes = !dogGroup.hidden && !dogInput.disabled && dogInput.required;
              dogInput.value = '2';

              document.getElementById('dog-no').click();
              const hiddenOnNo = dogGroup.hidden && dogInput.disabled && !dogInput.required && dogInput.value === '';

              document.getElementById('scope-full').click();
              const allCheckedCount = [...document.querySelectorAll('input[name="selectedItems"]:checked')].length;

              document.querySelector('[data-format-filter="wanderung"]').click();
              const visibleDaysForHikes = [...document.querySelectorAll('.reg-day-card:not([hidden])')].length;

              document.querySelector('[data-format-filter="all"]').click();
              document.getElementById('btn-clear-program').click();
              const clearedCount = [...document.querySelectorAll('input[name="selectedItems"]:checked')].length;

              return { initialHidden, shownOnYes, hiddenOnNo, allCheckedCount, visibleDaysForHikes, clearedCount };
            })()`
          });
          const res = domTest.result.value;
          assert.equal(res.initialHidden, true, 'Hundeanzahl muss initial ausgeblendet sein');
          assert.equal(res.shownOnYes, true, 'Hundeanzahl muss bei Ja eingeblendet und Pflichtfeld sein');
          assert.equal(res.hiddenOnNo, true, 'Hundeanzahl muss bei Nein wieder ausgeblendet und geleert werden');
          assert.equal(res.allCheckedCount, BOOKABLE_ITEMS_BY_ID.size, `Gesamte Veranstaltung muss alle ${BOOKABLE_ITEMS_BY_ID.size} buchbaren Punkte wählen`);
          assert.equal(res.visibleDaysForHikes, 2, 'Filter Wanderungen muss genau die 2 Exkursionstage zeigen');
          assert.equal(res.clearedCount, 0, 'Auswahl zurücksetzen muss alle Punkte abwählen');
        }

        pageWs.close();
        await fetch(`http://127.0.0.1:${port}/json/close/${tabInfo.id}`).catch(() => {});
      }

      assert.equal(exceptions.length, 0, `JavaScript-Ausnahmen im Browser: ${exceptions.join('; ')}`);
    } finally {
      if (chrome.exitCode === null) {
        chrome.kill('SIGTERM');
        await new Promise((r) => chrome.once('close', r));
      }
      await new Promise((r) => setTimeout(r, 200));
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      } catch {
        // ignore delayed OS handle release in /tmp
      }
    }
  }

  await runChromeDomChecks();
}

db.close();
mockUpstream.close();
console.log('\nALLE TESTS ERFOLGREICH BESTANDEN! (Statik, API, SQLite/D1, E-Mail, Webhook, Sicherheit, DSGVO & Chrome-Responsivität)');
