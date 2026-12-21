import { PROGRAM_CATALOG } from '../../_lib/program-catalog.js';
import {
  jsonResponse,
  verifyCsrfRequest,
  checkRateLimit,
  verifyTurnstile,
  generateSecureToken,
  sha256Hex
} from '../../_lib/security.js';
import { validateRegistrationPayload } from '../../_lib/validation.js';
import {
  computeAvailability,
  evaluateWaitlistNeed,
  allocateRegistrationNumber,
  getUnverifiedTtlHours,
  logAudit,
  serializeParticipantPublic
} from '../../_lib/db.js';
import { sendParticipantMail } from '../../_lib/mail.js';
import { dispatchN8nWebhook } from '../../_lib/webhook.js';

export async function onRequestPost({ request, env }) {
  if (!env?.DB) {
    return jsonResponse(
      {
        ok: false,
        message: 'Die Teilnehmerdatenbank (Cloudflare D1) ist derzeit noch nicht angebunden.'
      },
      503
    );
  }

  const csrfCheck = await verifyCsrfRequest(request, env);
  if (!csrfCheck.ok) {
    return jsonResponse({ ok: false, message: csrfCheck.message }, csrfCheck.status);
  }

  const rate = await checkRateLimit(request, env, 'register_create', 8, 900);
  if (!rate.allowed) {
    return jsonResponse(
      {
        ok: false,
        message: `Zu viele Anmeldeversuche in kurzer Zeit. Bitte warte ca. ${Math.ceil(rate.retryAfterSeconds / 60)} Minute(n) und versuche es erneut.`
      },
      429,
      { 'Retry-After': String(rate.retryAfterSeconds) }
    );
  }

  let rawBody;
  try {
    const text = await request.text();
    if (text.length > 32768) {
      return jsonResponse({ ok: false, message: 'Die Anfrage überschreitet die zulässige Größe.' }, 413);
    }
    rawBody = JSON.parse(text);
  } catch {
    return jsonResponse({ ok: false, message: 'Ungültige JSON-Daten.' }, 400);
  }

  const validation = validateRegistrationPayload(rawBody, 'create');
  if (!validation.ok) {
    return jsonResponse(
      {
        ok: false,
        message: validation.message,
        errors: validation.errors
      },
      422
    );
  }

  const data = validation.data;

  const turnstileCheck = await verifyTurnstile(request, env, data.turnstileToken);
  if (!turnstileCheck.ok) {
    return jsonResponse(
      {
        ok: false,
        message: turnstileCheck.message,
        errors: { turnstileToken: turnstileCheck.message }
      },
      turnstileCheck.status || 400
    );
  }

  const availability = await computeAvailability(env);

  // Prüfung auf Mehrfachanmeldung (gleiche normalisierte E-Mail-Adresse, nicht storniert)
  const existing = await env.DB.prepare(
    `SELECT id, registration_number, email_verification_status, participant_status
     FROM registrations
     WHERE email_normalized = ? AND participant_status != 'storniert'`
  ).bind(data.emailNormalized).first();

  if (existing) {
    return jsonResponse(
      {
        ok: false,
        code: 'DUPLICATE_REGISTRATION',
        message:
          'Für diese E-Mail-Adresse liegt bereits eine aktive Anmeldung für den Coexistence Walk 2027 vor. Bitte prüfe dein Postfach auf deinen Bestätigungs- oder Verwaltungslink oder fordere den Link unten erneut an.'
      },
      409
    );
  }

  const waitlistEval = evaluateWaitlistNeed(availability, data.selectedDays, data.dogCount);
  const initialParticipantStatus = waitlistEval.shouldWaitlist ? 'warteliste' : 'eingegangen';

  const id = crypto.randomUUID();
  const registrationNumber = await allocateRegistrationNumber(env);
  const now = new Date();
  const nowIso = now.toISOString();
  const ttlHours = getUnverifiedTtlHours(env);
  const expiresIso = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();

  const rawVerifyToken = generateSecureToken(32);
  const verifyTokenHash = await sha256Hex(`verify:${rawVerifyToken}`);
  const rawManageToken = generateSecureToken(32);
  const manageTokenHash = await sha256Hex(`manage:${rawManageToken}`);

  const legal = PROGRAM_CATALOG.legalVersions;
  const mediaTs = data.consentMedia ? nowIso : null;
  const newsletterTs = data.consentNewsletter ? nowIso : null;

  try {
    await env.DB.prepare(
      `INSERT INTO registrations (
        id, registration_number, created_at, updated_at,
        salutation, academic_title, first_name, last_name, email, email_normalized, phone,
        participation_scope, selected_days_json, selected_items_json,
        arrival_date, departure_date, travel_mode, carpool_interest, brings_dog, dog_count,
        registration_status, email_verification_status, verify_token_hash, verify_token_expires_at, manage_token_hash,
        participant_status, waitlist_reason,
        terms_accepted, terms_version, terms_accepted_at,
        privacy_acknowledged, privacy_version, privacy_acknowledged_at,
        org_notes_acknowledged, org_notes_version, org_notes_acknowledged_at,
        consent_media, consent_media_at, consent_media_updated_at,
        consent_newsletter, consent_newsletter_at, consent_newsletter_updated_at
      ) VALUES (
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        'pending_verification', 'pending', ?, ?, ?,
        ?, ?,
        1, ?, ?,
        1, ?, ?,
        1, ?, ?,
        ?, ?, ?,
        ?, ?, ?
      )`
    ).bind(
      id, registrationNumber, nowIso, nowIso,
      data.salutation, data.academicTitle, data.firstName, data.lastName, data.email, data.emailNormalized, data.phone,
      data.participationScope, JSON.stringify(data.selectedDays), JSON.stringify(data.selectedItems),
      data.arrivalDate, data.departureDate, data.travelMode, data.carpoolInterest ? 1 : 0, data.bringsDog, data.dogCount,
      verifyTokenHash, expiresIso, manageTokenHash,
      initialParticipantStatus, waitlistEval.reason,
      legal.terms, nowIso,
      legal.privacy, nowIso,
      legal.orgNotes, nowIso,
      data.consentMedia ? 1 : 0, mediaTs, mediaTs,
      data.consentNewsletter ? 1 : 0, newsletterTs, newsletterTs
    ).run();
  } catch (err) {
    const msg = String(err?.message || '');
    if (msg.includes('UNIQUE') && msg.includes('email_normalized')) {
      return jsonResponse(
        {
          ok: false,
          code: 'DUPLICATE_REGISTRATION',
          message: 'Für diese E-Mail-Adresse existiert bereits eine aktive Anmeldung.'
        },
        409
      );
    }
    return jsonResponse(
      {
        ok: false,
        message: 'Deine Anmeldung konnte aufgrund eines Datenbankfehlers nicht gespeichert werden. Bitte versuche es erneut.'
      },
      500
    );
  }

  await logAudit(
    env,
    registrationNumber,
    'participant',
    'registration_created',
    `status=${initialParticipantStatus}; scope=${data.participationScope}; days=${data.selectedDays.length}`
  );

  const savedRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(id).first();
  const mailResult = await sendParticipantMail(request, env, savedRow, 'verification', {
    rawVerifyToken,
    rawManageToken
  });
  await dispatchN8nWebhook(env, 'registration.created', savedRow);

  const freshRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(id).first();

  return jsonResponse(
    {
      ok: true,
      registration: serializeParticipantPublic(freshRow),
      mailDispatched: mailResult.ok,
      mailStatus: mailResult.status,
      verificationExpiresInHours: ttlHours,
      message: mailResult.ok
        ? 'Deine Anmeldung wurde entgegengenommen. Bitte öffne jetzt dein E-Mail-Postfach und bestätige deine E-Mail-Adresse über den zugesendeten Verifizierungslink.'
        : 'Deine Anmeldung wurde unter deiner Anmeldenummer gespeichert, jedoch konnte die Verifizierungs-E-Mail derzeit technisch nicht versendet werden. Bitte notiere deine Anmeldenummer und kontaktiere info@coexistence-walk.de.'
    },
    201
  );
}

