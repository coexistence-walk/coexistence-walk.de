import { PROGRAM_CATALOG } from '../../_lib/program-catalog.js';
import {
  jsonResponse,
  issueCsrfToken,
  verifyCsrfRequest,
  checkRateLimit,
  verifyTurnstile,
  generateSecureToken,
  sha256Hex
} from '../../_lib/security.js';
import { validateEmailOnly } from '../../_lib/validation.js';
import { logAudit } from '../../_lib/db.js';
import { sendNewsletterMail } from '../../_lib/newsletter-mail.js';

export async function onRequestGet({ request, env }) {
  const csrf = await issueCsrfToken(request, env);
  const headers = {};
  if (csrf.ok && csrf.cookie) headers['Set-Cookie'] = csrf.cookie;
  const siteKey = (env?.TURNSTILE_SITE_KEY || '').trim();
  return jsonResponse(
    {
      ok: true,
      csrfToken: csrf.ok ? csrf.token : '',
      dbReady: Boolean(env?.DB),
      turnstile: { enabled: Boolean(siteKey), siteKey },
      privacyVersion: PROGRAM_CATALOG.legalVersions.privacy
    },
    200,
    headers
  );
}

export async function onRequestPost({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ ok: false, message: 'Datenbank nicht verbunden.' }, 503);
  }

  const csrf = await verifyCsrfRequest(request, env);
  if (!csrf.ok) return jsonResponse({ ok: false, message: csrf.message }, csrf.status);

  const rate = await checkRateLimit(request, env, 'newsletter_subscribe', 8, 900);
  if (!rate.allowed) {
    return jsonResponse(
      { ok: false, message: 'Zu viele Anfragen in kurzer Zeit. Bitte versuche es in einigen Minuten erneut.' },
      429,
      { 'Retry-After': String(rate.retryAfterSeconds) }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, message: 'Ungültige Anfrage.' }, 400);
  }

  const errors = {};
  const emailCheck = validateEmailOnly(body?.email);
  if (!emailCheck.ok) errors.email = emailCheck.message;

  const firstName = String(body?.firstName ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (/[<>]/.test(firstName)) {
    errors.firstName = 'Der Vorname enthält ungültige Zeichen.';
  }

  if (body?.consentNewsletter !== true) {
    errors.consentNewsletter = 'Bitte bestätige deine freiwillige Einwilligung zum Erhalt des Newsletters.';
  }
  if (body?.acknowledgedPrivacy !== true) {
    errors.acknowledgedPrivacy = 'Bitte bestätige die Kenntnisnahme der Datenschutzhinweise.';
  }

  if (Object.keys(errors).length > 0) {
    return jsonResponse({ ok: false, message: 'Bitte überprüfe deine Eingaben.', errors }, 422);
  }

  const ts = await verifyTurnstile(request, env, body?.turnstileToken);
  if (!ts.ok) {
    return jsonResponse({ ok: false, message: ts.message, errors: { turnstileToken: ts.message } }, ts.status || 400);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresIso = new Date(now.getTime() + 48 * 3600 * 1000).toISOString();
  const rawVerifyToken = generateSecureToken(32);
  const verifyHash = await sha256Hex(`nl_verify:${rawVerifyToken}`);
  const rawUnsubToken = generateSecureToken(32);
  const unsubHash = await sha256Hex(`nl_unsub:${rawUnsubToken}`);
  const privacyVer = PROGRAM_CATALOG.legalVersions.privacy;

  const existing = await env.DB.prepare(
    'SELECT * FROM newsletter_subscribers WHERE email_normalized = ?'
  ).bind(emailCheck.email).first();

  let subscriberId = existing?.id || crypto.randomUUID();

  if (existing && existing.status === 'subscribed') {
    // Keine E-Mail-Enumeration: freundliche einheitliche Bestätigung
    return jsonResponse({
      ok: true,
      mailDispatched: true,
      message: 'Vielen Dank! Bitte prüfe dein E-Mail-Postfach und bestätige ggf. deine Anmeldung über den zugesendeten Link.'
    });
  }

  if (existing) {
    await env.DB.prepare(
      `UPDATE newsletter_subscribers
       SET updated_at = ?, first_name = ?, status = 'pending', unsubscribed_at = NULL,
           verify_token_hash = ?, verify_token_expires_at = ?, unsubscribe_token_hash = ?,
           privacy_version = ?, consent_at = ?
       WHERE id = ?`
    ).bind(nowIso, firstName, verifyHash, expiresIso, unsubHash, privacyVer, nowIso, subscriberId).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO newsletter_subscribers (
        id, created_at, updated_at, email, email_normalized, first_name,
        status, verify_token_hash, verify_token_expires_at, unsubscribe_token_hash,
        privacy_acknowledged, privacy_version, consent_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, 1, ?, ?)`
    ).bind(
      subscriberId, nowIso, nowIso, String(body.email).trim(), emailCheck.email, firstName,
      verifyHash, expiresIso, unsubHash, privacyVer, nowIso
    ).run();
  }

  await logAudit(env, null, 'newsletter', 'newsletter_requested', 'Double-Opt-In angefordert');
  const row = await env.DB.prepare('SELECT * FROM newsletter_subscribers WHERE id = ?').bind(subscriberId).first();
  const mailRes = await sendNewsletterMail(request, env, row, 'verify', { rawVerifyToken, rawUnsubToken });

  return jsonResponse(
    {
      ok: true,
      mailDispatched: mailRes.ok,
      mailStatus: mailRes.status,
      message: mailRes.ok
        ? 'Vielen Dank! Wir haben dir eine E-Mail mit einem Bestätigungslink gesendet. Erst nach dem Klick auf den Link bist du für den Newsletter eingetragen.'
        : 'Deine Anfrage wurde gespeichert, die Bestätigungs-E-Mail konnte jedoch technisch nicht versendet werden. Bitte kontaktiere info@coexistence-walk.de.'
    },
    201
  );
}

