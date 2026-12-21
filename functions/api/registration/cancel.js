import {
  jsonResponse,
  verifyCsrfRequest,
  checkRateLimit,
  sha256Hex
} from '../../_lib/security.js';
import {
  logAudit,
  serializeParticipantPublic,
  promoteWaitlistCandidates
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
  const rate = await checkRateLimit(request, env, 'manage_cancel', 8, 900);
  if (!rate.allowed) {
    return jsonResponse({ ok: false, message: 'Zu viele Anfragen.' }, 429);
  }

  const rawToken = (request.headers.get('X-Manage-Token') || '').trim();
  if (!/^[0-9a-f]{64}$/.test(rawToken)) {
    return jsonResponse({ ok: false, message: 'Ungültiger Verwaltungslink.' }, 401);
  }
  const tokenHash = await sha256Hex(`manage:${rawToken}`);
  const row = await env.DB.prepare(
    'SELECT * FROM registrations WHERE manage_token_hash = ?'
  ).bind(tokenHash).first();

  if (!row) {
    return jsonResponse({ ok: false, message: 'Anmeldung nicht gefunden oder Link abgelaufen.' }, 404);
  }

  if (row.participant_status === 'storniert') {
    return jsonResponse({
      ok: true,
      registration: serializeParticipantPublic(row),
      message: 'Deine Anmeldung war bereits storniert.'
    });
  }

  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE registrations
     SET participant_status = 'storniert',
         registration_status = 'cancelled',
         waitlist_reason = '',
         cancelled_at = ?,
         verify_token_hash = NULL,
         verify_token_expires_at = NULL,
         updated_at = ?
     WHERE id = ?`
  ).bind(nowIso, nowIso, row.id).run();

  await logAudit(env, row.registration_number, 'participant', 'registration_cancelled', 'Stornierung über Selbstverwaltungslink');

  const updatedRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();
  const mailResult = await sendParticipantMail(request, env, updatedRow, 'cancelled');
  await dispatchN8nWebhook(env, 'registration.cancelled', updatedRow);

  await promoteWaitlistCandidates(request, env, {
    sendMailFn: sendParticipantMail,
    dispatchWebhookFn: dispatchN8nWebhook
  });

  const finalRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();

  return jsonResponse({
    ok: true,
    registration: serializeParticipantPublic(finalRow),
    mailDispatched: mailResult.ok,
    message: 'Deine Anmeldung wurde erfolgreich storniert. Dein Platz wurde für die Warteliste freigegeben.'
  });
}

