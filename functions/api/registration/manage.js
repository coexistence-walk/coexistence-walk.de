import {
  jsonResponse,
  verifyCsrfRequest,
  checkRateLimit,
  sha256Hex
} from '../../_lib/security.js';
import { validateRegistrationPayload } from '../../_lib/validation.js';
import {
  computeAvailability,
  evaluateWaitlistNeed,
  logAudit,
  serializeParticipantPublic,
  promoteWaitlistCandidates
} from '../../_lib/db.js';
import { sendParticipantMail } from '../../_lib/mail.js';
import { dispatchN8nWebhook } from '../../_lib/webhook.js';

async function loadRegistrationByManageHeader(request, env) {
  const rawToken = (request.headers.get('X-Manage-Token') || '').trim();
  if (!/^[0-9a-f]{64}$/.test(rawToken)) {
    return { ok: false, status: 401, message: 'Ungültiger oder fehlender persönlicher Verwaltungslink.' };
  }
  const tokenHash = await sha256Hex(`manage:${rawToken}`);
  const row = await env.DB.prepare(
    'SELECT * FROM registrations WHERE manage_token_hash = ?'
  ).bind(tokenHash).first();

  if (!row) {
    return {
      ok: false,
      status: 404,
      message: 'Dieser Verwaltungslink ist nicht mehr gültig (ggf. wurde ein neuer Link angefordert oder der Datensatz gelöscht).'
    };
  }
  return { ok: true, row };
}

export async function onRequestGet({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ ok: false, message: 'Datenbank nicht verbunden.' }, 503);
  }
  const rate = await checkRateLimit(request, env, 'manage_read', 30, 900);
  if (!rate.allowed) {
    return jsonResponse({ ok: false, message: 'Zu viele Abfragen. Bitte warte kurz.' }, 429);
  }
  const auth = await loadRegistrationByManageHeader(request, env);
  if (!auth.ok) {
    return jsonResponse({ ok: false, message: auth.message }, auth.status);
  }
  const availability = await computeAvailability(env, auth.row.id);
  return jsonResponse({
    ok: true,
    registration: serializeParticipantPublic(auth.row),
    availability
  });
}

export async function onRequestPatch({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ ok: false, message: 'Datenbank nicht verbunden.' }, 503);
  }
  const csrfCheck = await verifyCsrfRequest(request, env);
  if (!csrfCheck.ok) {
    return jsonResponse({ ok: false, message: csrfCheck.message }, csrfCheck.status);
  }
  const rate = await checkRateLimit(request, env, 'manage_update', 15, 900);
  if (!rate.allowed) {
    return jsonResponse({ ok: false, message: 'Zu viele Änderungen in kurzer Zeit.' }, 429);
  }

  const auth = await loadRegistrationByManageHeader(request, env);
  if (!auth.ok) {
    return jsonResponse({ ok: false, message: auth.message }, auth.status);
  }
  const row = auth.row;

  if (row.participant_status === 'storniert') {
    return jsonResponse(
      { ok: false, message: 'Eine stornierte Anmeldung kann nicht mehr bearbeitet werden. Bitte melde dich bei Bedarf neu an.' },
      409
    );
  }

  let rawBody;
  try {
    rawBody = await request.json();
  } catch {
    return jsonResponse({ ok: false, message: 'Ungültige JSON-Daten.' }, 400);
  }

  const validation = validateRegistrationPayload(rawBody, 'update');
  if (!validation.ok) {
    return jsonResponse(
      { ok: false, message: validation.message, errors: validation.errors },
      422
    );
  }
  const data = validation.data;

  // Kapazitätsprüfung ohne die eigene bisherige Buchung
  const availability = await computeAvailability(env, row.id);
  const waitlistEval = evaluateWaitlistNeed(availability, data.selectedDays, data.dogCount);

  let nextStatus = row.participant_status;
  let nextReason = row.waitlist_reason;
  if (waitlistEval.shouldWaitlist) {
    nextStatus = 'warteliste';
    nextReason = waitlistEval.reason;
  } else if (row.email_verification_status === 'verified') {
    nextStatus = 'bestaetigt';
    nextReason = '';
  } else {
    nextStatus = 'eingegangen';
    nextReason = '';
  }

  const nowIso = new Date().toISOString();

  // Einwilligungszeitstempel DSGVO-genau fortschreiben
  const prevMedia = Boolean(row.consent_media);
  let mediaAt = row.consent_media_at;
  let mediaUpdatedAt = row.consent_media_updated_at;
  if (data.consentMedia !== prevMedia) {
    mediaUpdatedAt = nowIso;
    mediaAt = data.consentMedia ? nowIso : null;
  }

  const prevNews = Boolean(row.consent_newsletter);
  let newsAt = row.consent_newsletter_at;
  let newsUpdatedAt = row.consent_newsletter_updated_at;
  if (data.consentNewsletter !== prevNews) {
    newsUpdatedAt = nowIso;
    newsAt = data.consentNewsletter ? nowIso : null;
  }

  await env.DB.prepare(
    `UPDATE registrations
     SET updated_at = ?,
         salutation = ?,
         academic_title = ?,
         first_name = ?,
         last_name = ?,
         phone = ?,
         participation_scope = ?,
         selected_days_json = ?,
         selected_items_json = ?,
         arrival_date = ?,
         departure_date = ?,
         travel_mode = ?,
         carpool_interest = ?,
         brings_dog = ?,
         dog_count = ?,
         participant_status = ?,
         waitlist_reason = ?,
         consent_media = ?,
         consent_media_at = ?,
         consent_media_updated_at = ?,
         consent_newsletter = ?,
         consent_newsletter_at = ?,
         consent_newsletter_updated_at = ?
     WHERE id = ?`
  ).bind(
    nowIso,
    data.salutation,
    data.academicTitle,
    data.firstName,
    data.lastName,
    data.phone,
    data.participationScope,
    JSON.stringify(data.selectedDays),
    JSON.stringify(data.selectedItems),
    data.arrivalDate,
    data.departureDate,
    data.travelMode,
    data.carpoolInterest ? 1 : 0,
    data.bringsDog,
    data.dogCount,
    nextStatus,
    nextReason,
    data.consentMedia ? 1 : 0,
    mediaAt,
    mediaUpdatedAt,
    data.consentNewsletter ? 1 : 0,
    newsAt,
    newsUpdatedAt,
    row.id
  ).run();

  await logAudit(env, row.registration_number, 'participant', 'registration_updated', `status=${nextStatus}`);

  const updatedRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();
  const mailResult = await sendParticipantMail(request, env, updatedRow, 'updated');
  await dispatchN8nWebhook(env, 'registration.updated', updatedRow);

  // Falls durch Reduzierung von Tagen/Hunden Kapazität für Wartelisten-Kandidaten frei wurde
  await promoteWaitlistCandidates(request, env, {
    sendMailFn: sendParticipantMail,
    dispatchWebhookFn: dispatchN8nWebhook
  });

  const finalRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();

  return jsonResponse({
    ok: true,
    registration: serializeParticipantPublic(finalRow),
    mailDispatched: mailResult.ok,
    message:
      nextStatus === 'warteliste'
        ? `Deine Änderungen wurden gespeichert. Hinweis: Aufgrund der Kapazitätsgrenze (${nextReason}) wird deine Anmeldung auf der Warteliste geführt.`
        : 'Deine Änderungen wurden erfolgreich gespeichert.'
  });
}

export async function onRequestDelete({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ ok: false, message: 'Datenbank nicht verbunden.' }, 503);
  }
  const csrfCheck = await verifyCsrfRequest(request, env);
  if (!csrfCheck.ok) {
    return jsonResponse({ ok: false, message: csrfCheck.message }, csrfCheck.status);
  }
  const rate = await checkRateLimit(request, env, 'manage_delete', 8, 900);
  if (!rate.allowed) {
    return jsonResponse({ ok: false, message: 'Zu viele Anfragen.' }, 429);
  }

  const auth = await loadRegistrationByManageHeader(request, env);
  if (!auth.ok) {
    return jsonResponse({ ok: false, message: auth.message }, auth.status);
  }
  const regNumber = auth.row.registration_number;

  await env.DB.prepare('DELETE FROM registrations WHERE id = ?').bind(auth.row.id).run();
  await logAudit(env, regNumber, 'participant', 'gdpr_erasure', 'Personenbezogene Daten durch Teilnehmenden gelöscht');
  await dispatchN8nWebhook(env, 'registration.deleted', null, { registrationNumber: regNumber });

  await promoteWaitlistCandidates(request, env, {
    sendMailFn: sendParticipantMail,
    dispatchWebhookFn: dispatchN8nWebhook
  });

  return jsonResponse({
    ok: true,
    registrationNumber: regNumber,
    message: 'Deine Anmeldung und sämtliche gespeicherten personenbezogenen Daten wurden gemäß DSGVO vollständig gelöscht.'
  });
}

