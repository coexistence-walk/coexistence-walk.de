import {
  jsonResponse,
  verifyCsrfRequest,
  checkRateLimit,
  sha256Hex
} from '../../_lib/security.js';
import {
  computeAvailability,
  evaluateWaitlistNeed,
  safeJsonArray,
  logAudit,
  serializeParticipantPublic
} from '../../_lib/db.js';
import { sendParticipantMail } from '../../_lib/mail.js';
import { dispatchN8nWebhook } from '../../_lib/webhook.js';

export async function onRequestPost({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ ok: false, message: 'Datenbank nicht verbunden.' }, 503);
  }

  const csrfCheck = await verifyCsrfRequest(request, env);
  if (!csrfCheck.ok) {
    return jsonResponse({ ok: false, message: csrfCheck.message }, csrfCheck.status);
  }

  const rate = await checkRateLimit(request, env, 'register_verify', 15, 900);
  if (!rate.allowed) {
    return jsonResponse(
      { ok: false, message: 'Zu viele Anfragen. Bitte warte einen Moment und versuche es erneut.' },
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

  const rawToken = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!/^[0-9a-f]{64}$/.test(rawToken)) {
    return jsonResponse(
      {
        ok: false,
        message: 'Der Verifizierungslink ist ungültig oder unvollständig.'
      },
      400
    );
  }

  const tokenHash = await sha256Hex(`verify:${rawToken}`);
  const row = await env.DB.prepare(
    'SELECT * FROM registrations WHERE verify_token_hash = ?'
  ).bind(tokenHash).first();

  if (!row) {
    return jsonResponse(
      {
        ok: false,
        message: 'Dieser Verifizierungslink wurde bereits verwendet, ist abgelaufen oder existiert nicht.'
      },
      404
    );
  }

  if (row.participant_status === 'storniert') {
    return jsonResponse(
      {
        ok: false,
        message: 'Diese Anmeldung wurde bereits storniert.'
      },
      409
    );
  }

  if (row.email_verification_status === 'verified') {
    return jsonResponse({
      ok: true,
      alreadyVerified: true,
      registration: serializeParticipantPublic(row),
      message: 'Deine E-Mail-Adresse wurde bereits erfolgreich bestätigt.'
    });
  }

  const nowIso = new Date().toISOString();
  if (row.verify_token_expires_at && String(row.verify_token_expires_at) < nowIso) {
    await env.DB.prepare('DELETE FROM registrations WHERE id = ?').bind(row.id).run();
    await logAudit(env, row.registration_number, 'system', 'expired_token_rejected', 'Verifizierung nach Fristablauf');
    return jsonResponse(
      {
        ok: false,
        message: 'Die Verifizierungsfrist für diese Anmeldung ist abgelaufen. Bitte fülle das Anmeldeformular erneut aus.'
      },
      410
    );
  }

  // Aktuelle Kapazität zum Zeitpunkt der Verifizierung prüfen
  const availability = await computeAvailability(env, row.id);
  const selectedDays = safeJsonArray(row.selected_days_json);
  const dogCount = Number(row.dog_count) || 0;
  const waitlistEval = evaluateWaitlistNeed(availability, selectedDays, dogCount);

  const nextStatus = waitlistEval.shouldWaitlist ? 'warteliste' : 'bestaetigt';
  const nextReason = waitlistEval.shouldWaitlist ? waitlistEval.reason : '';

  await env.DB.prepare(
    `UPDATE registrations
     SET email_verification_status = 'verified',
         email_verified_at = ?,
         registration_status = 'active',
         verify_token_hash = NULL,
         verify_token_expires_at = NULL,
         participant_status = ?,
         waitlist_reason = ?,
         updated_at = ?
     WHERE id = ?`
  ).bind(nowIso, nextStatus, nextReason, nowIso, row.id).run();

  await logAudit(env, row.registration_number, 'participant', 'email_verified', `participant_status=${nextStatus}`);

  const updatedRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();
  const mailResult = await sendParticipantMail(request, env, updatedRow, 'confirmation');
  await dispatchN8nWebhook(env, 'registration.verified', updatedRow);

  const finalRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();

  return jsonResponse({
    ok: true,
    registration: serializeParticipantPublic(finalRow),
    mailDispatched: mailResult.ok,
    mailStatus: mailResult.status,
    message:
      nextStatus === 'warteliste'
        ? `Deine E-Mail-Adresse ist bestätigt. Aufgrund der erreichten Kapazitätsgrenze (${nextReason}) steht deine Anmeldung auf der automatischen Warteliste.`
        : 'Deine E-Mail-Adresse wurde erfolgreich bestätigt – deine Anmeldung zum COEXISTENCE WALK 2027 ist verbindlich bestätigt!'
  });
}

