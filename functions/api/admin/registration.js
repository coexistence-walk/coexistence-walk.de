import { VALID_DAY_DATES } from '../../_lib/program-catalog.js';
import {
  jsonResponse,
  requireAdminSession,
  verifyCsrfRequest,
  generateSecureToken,
  sha256Hex
} from '../../_lib/security.js';
import {
  getUnverifiedTtlHours,
  cleanupExpiredUnverified,
  logAudit,
  serializeParticipantAdmin,
  promoteWaitlistCandidates
} from '../../_lib/db.js';
import { sendParticipantMail } from '../../_lib/mail.js';
import { dispatchN8nWebhook } from '../../_lib/webhook.js';

const ALLOWED_PARTICIPANT_STATUS = new Set(['eingegangen', 'bestaetigt', 'warteliste', 'storniert']);
const ALLOWED_CHECKIN_STATUS = new Set(['ausstehend', 'eingecheckt', 'nicht_erschienen']);

export async function onRequestGet({ request, env }) {
  const auth = await requireAdminSession(request, env);
  if (!auth.ok) return jsonResponse({ ok: false, message: auth.message }, auth.status);

  const id = (new URL(request.url).searchParams.get('id') || '').trim();
  if (!id) return jsonResponse({ ok: false, message: 'ID fehlt.' }, 400);

  const row = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(id).first();
  if (!row) return jsonResponse({ ok: false, message: 'Teilnehmer nicht gefunden.' }, 404);

  const logsRes = await env.DB.prepare(
    'SELECT created_at, actor, action, details FROM audit_logs WHERE registration_number = ? ORDER BY id DESC LIMIT 50'
  ).bind(row.registration_number).all();

  return jsonResponse({
    ok: true,
    registration: serializeParticipantAdmin(row),
    auditLogs: logsRes?.results || []
  });
}

export async function onRequestPatch({ request, env }) {
  const auth = await requireAdminSession(request, env);
  if (!auth.ok) return jsonResponse({ ok: false, message: auth.message }, auth.status);

  const csrf = await verifyCsrfRequest(request, env);
  if (!csrf.ok) return jsonResponse({ ok: false, message: csrf.message }, csrf.status);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, message: 'Ungültige JSON-Daten.' }, 400);
  }

  const id = typeof body?.id === 'string' ? body.id.trim() : '';
  if (!id) return jsonResponse({ ok: false, message: 'Teilnehmer-ID fehlt.' }, 400);

  const row = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(id).first();
  if (!row) return jsonResponse({ ok: false, message: 'Teilnehmer nicht gefunden.' }, 404);

  const nowIso = new Date().toISOString();
  let nextStatus = row.participant_status;
  let nextRegistrationStatus = row.registration_status;
  let nextCancelledAt = row.cancelled_at;
  let nextWaitlistReason = row.waitlist_reason;

  if (body.participantStatus !== undefined) {
    if (!ALLOWED_PARTICIPANT_STATUS.has(body.participantStatus)) {
      return jsonResponse({ ok: false, message: 'Ungültiger Teilnehmerstatus.' }, 422);
    }
    nextStatus = body.participantStatus;
    if (nextStatus === 'storniert') {
      nextRegistrationStatus = 'cancelled';
      nextCancelledAt = row.cancelled_at || nowIso;
      nextWaitlistReason = '';
    } else if (nextStatus === 'bestaetigt') {
      nextRegistrationStatus = 'active';
      nextCancelledAt = null;
      nextWaitlistReason = '';
    } else if (nextStatus === 'warteliste') {
      nextCancelledAt = null;
      if (typeof body.waitlistReason === 'string') {
        nextWaitlistReason = body.waitlistReason.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 200);
      }
    } else {
      nextCancelledAt = null;
    }
  }

  let nextCheckin = row.checkin_status;
  let nextCheckedInAt = row.checked_in_at;
  if (body.checkinStatus !== undefined) {
    if (!ALLOWED_CHECKIN_STATUS.has(body.checkinStatus)) {
      return jsonResponse({ ok: false, message: 'Ungültiger Check-in-Status.' }, 422);
    }
    nextCheckin = body.checkinStatus;
    nextCheckedInAt = nextCheckin === 'eingecheckt' ? (row.checked_in_at || nowIso) : null;
  }

  let nextNotes = row.internal_notes;
  if (body.internalNotes !== undefined) {
    nextNotes = String(body.internalNotes ?? '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .trim()
      .slice(0, 4000);
  }

  await env.DB.prepare(
    `UPDATE registrations
     SET participant_status = ?,
         registration_status = ?,
         waitlist_reason = ?,
         cancelled_at = ?,
         checkin_status = ?,
         checked_in_at = ?,
         internal_notes = ?,
         updated_at = ?
     WHERE id = ?`
  ).bind(
    nextStatus,
    nextRegistrationStatus,
    nextWaitlistReason,
    nextCancelledAt,
    nextCheckin,
    nextCheckedInAt,
    nextNotes,
    nowIso,
    row.id
  ).run();

  const changes = [];
  if (nextStatus !== row.participant_status) changes.push(`status:${row.participant_status}->${nextStatus}`);
  if (nextCheckin !== row.checkin_status) changes.push(`checkin:${row.checkin_status}->${nextCheckin}`);
  if (nextNotes !== row.internal_notes) changes.push('internal_notes_updated');

  if (changes.length) {
    await logAudit(env, row.registration_number, 'admin', 'admin_updated', changes.join(', '));
  }

  const updatedRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();

  let mailResult = null;
  if (body.notifyParticipant === true && nextStatus !== row.participant_status) {
    if (nextStatus === 'bestaetigt' || nextStatus === 'warteliste') {
      mailResult = await sendParticipantMail(request, env, updatedRow, 'confirmation');
    } else if (nextStatus === 'storniert') {
      mailResult = await sendParticipantMail(request, env, updatedRow, 'cancelled');
    }
  }

  const webhookEvent =
    nextCheckin !== row.checkin_status && nextCheckin === 'eingecheckt'
      ? 'registration.checked_in'
      : nextStatus === 'storniert' && row.participant_status !== 'storniert'
        ? 'registration.cancelled'
        : 'registration.updated';
  await dispatchN8nWebhook(env, webhookEvent, updatedRow);

  if (nextStatus === 'storniert' && row.participant_status !== 'storniert') {
    await promoteWaitlistCandidates(request, env, {
      sendMailFn: sendParticipantMail,
      dispatchWebhookFn: dispatchN8nWebhook
    });
  }

  const finalRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();

  return jsonResponse({
    ok: true,
    registration: serializeParticipantAdmin(finalRow),
    mailResult,
    message: 'Änderungen wurden gespeichert.'
  });
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAdminSession(request, env);
  if (!auth.ok) return jsonResponse({ ok: false, message: auth.message }, auth.status);

  const csrf = await verifyCsrfRequest(request, env);
  if (!csrf.ok) return jsonResponse({ ok: false, message: csrf.message }, csrf.status);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, message: 'Ungültige JSON-Daten.' }, 400);
  }

  const action = String(body?.action || '').trim();

  if (action === 'cleanup_expired') {
    const removed = await cleanupExpiredUnverified(env);
    return jsonResponse({
      ok: true,
      removed,
      message: `${removed} abgelaufene unverifizierte Anmeldung(en) wurden bereinigt.`
    });
  }

  if (action === 'update_capacity') {
    const updates = body?.capacities;
    if (!updates || typeof updates !== 'object') {
      return jsonResponse({ ok: false, message: 'Ungültige Kapazitätsdaten.' }, 422);
    }
    const nowIso = new Date().toISOString();
    for (const [key, val] of Object.entries(updates)) {
      const isAllowedKey =
        key === 'event_total' ||
        key === 'dogs_total' ||
        (key.startsWith('day:') && VALID_DAY_DATES.has(key.slice(4)));
      const num = Number(val);
      if (!isAllowedKey || !Number.isInteger(num) || num < 0 || num > 10000) {
        return jsonResponse({ ok: false, message: `Ungültiger Kapazitätswert für ${key}.` }, 422);
      }
      await env.DB.prepare(
        'INSERT OR REPLACE INTO capacity_config (scope_key, max_capacity, updated_at) VALUES (?, ?, ?)'
      ).bind(key, num, nowIso).run();
    }
    await logAudit(env, null, 'admin', 'capacity_updated', 'Kapazitätsgrenzen angepasst');
    const promoted = await promoteWaitlistCandidates(request, env, {
      sendMailFn: sendParticipantMail,
      dispatchWebhookFn: dispatchN8nWebhook
    });
    return jsonResponse({
      ok: true,
      promoted,
      message: promoted.length
        ? `Kapazitäten gespeichert. ${promoted.length} Wartelisten-Anmeldung(en) sind automatisch nachgerückt.`
        : 'Kapazitätsgrenzen wurden gespeichert.'
    });
  }

  if (action === 'send_bulk_reminders') {
    const targetRes = await env.DB.prepare(
      `SELECT * FROM registrations
       WHERE participant_status = 'bestaetigt'
         AND email_verification_status = 'verified'
         AND reminder_mail_status != 'sent'
       ORDER BY created_at ASC
       LIMIT 100`
    ).all();
    const targets = targetRes?.results || [];
    let sent = 0;
    let failed = 0;
    for (const t of targets) {
      const r = await sendParticipantMail(request, env, t, 'reminder');
      if (r.ok) sent += 1;
      else failed += 1;
    }
    await logAudit(env, null, 'admin', 'bulk_reminders', `sent=${sent}, failed=${failed}`);
    return jsonResponse({
      ok: failed === 0 || sent > 0,
      sent,
      failed,
      message:
        targets.length === 0
          ? 'Keine offenen bestätigten Teilnehmenden ohne Erinnerungsmail gefunden.'
          : `${sent} Erinnerungsmail(s) versendet${failed ? `, ${failed} fehlgeschlagen` : ''}.`
    });
  }

  // Einzelaktionen auf einem Teilnehmerdatensatz
  const id = typeof body?.id === 'string' ? body.id.trim() : '';
  if (!id) return jsonResponse({ ok: false, message: 'Teilnehmer-ID fehlt.' }, 400);
  const row = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(id).first();
  if (!row) return jsonResponse({ ok: false, message: 'Teilnehmer nicht gefunden.' }, 404);

  if (action === 'resend_verification') {
    const now = new Date();
    const nowIso = now.toISOString();
    const rawVerifyToken = generateSecureToken(32);
    const verifyHash = await sha256Hex(`verify:${rawVerifyToken}`);
    const rawManageToken = generateSecureToken(32);
    const manageHash = await sha256Hex(`manage:${rawManageToken}`);
    const expiresIso = new Date(now.getTime() + getUnverifiedTtlHours(env) * 3600 * 1000).toISOString();

    await env.DB.prepare(
      `UPDATE registrations
       SET verify_token_hash = ?, verify_token_expires_at = ?, manage_token_hash = ?, updated_at = ?
       WHERE id = ?`
    ).bind(verifyHash, expiresIso, manageHash, nowIso, row.id).run();

    const updated = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();
    const res = await sendParticipantMail(request, env, updated, 'verification', { rawVerifyToken, rawManageToken });
    await logAudit(env, row.registration_number, 'admin', 'resend_verification', `status=${res.status}`);
    const fresh = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();
    return jsonResponse({
      ok: res.ok,
      registration: serializeParticipantAdmin(fresh),
      message: res.ok ? 'Verifizierungs-E-Mail wurde erneut versendet.' : `Versand nicht erfolgreich: ${res.error}`
    }, res.ok ? 200 : 502);
  }

  if (action === 'send_confirmation') {
    const res = await sendParticipantMail(request, env, row, 'confirmation');
    await logAudit(env, row.registration_number, 'admin', 'send_confirmation', `status=${res.status}`);
    const fresh = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();
    return jsonResponse({
      ok: res.ok,
      registration: serializeParticipantAdmin(fresh),
      message: res.ok ? 'Bestätigungs-E-Mail wurde versendet.' : `Versand nicht erfolgreich: ${res.error}`
    }, res.ok ? 200 : 502);
  }

  if (action === 'send_reminder') {
    const res = await sendParticipantMail(request, env, row, 'reminder');
    await logAudit(env, row.registration_number, 'admin', 'send_reminder', `status=${res.status}`);
    const fresh = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();
    return jsonResponse({
      ok: res.ok,
      registration: serializeParticipantAdmin(fresh),
      message: res.ok ? 'Erinnerungs-E-Mail wurde versendet.' : `Versand nicht erfolgreich: ${res.error}`
    }, res.ok ? 200 : 502);
  }

  return jsonResponse({ ok: false, message: 'Unbekannte Aktion.' }, 400);
}

export async function onRequestDelete({ request, env }) {
  const auth = await requireAdminSession(request, env);
  if (!auth.ok) return jsonResponse({ ok: false, message: auth.message }, auth.status);

  const csrf = await verifyCsrfRequest(request, env);
  if (!csrf.ok) return jsonResponse({ ok: false, message: csrf.message }, csrf.status);

  const id = (new URL(request.url).searchParams.get('id') || '').trim();
  if (!id) return jsonResponse({ ok: false, message: 'Teilnehmer-ID fehlt.' }, 400);

  const row = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(id).first();
  if (!row) return jsonResponse({ ok: false, message: 'Teilnehmer nicht gefunden.' }, 404);

  const regNum = row.registration_number;
  await env.DB.prepare('DELETE FROM registrations WHERE id = ?').bind(id).run();
  await logAudit(env, regNum, 'admin', 'gdpr_erasure', 'Datensatz durch Administration gemäß DSGVO gelöscht');
  await dispatchN8nWebhook(env, 'registration.deleted', null, { registrationNumber: regNum });

  await promoteWaitlistCandidates(request, env, {
    sendMailFn: sendParticipantMail,
    dispatchWebhookFn: dispatchN8nWebhook
  });

  return jsonResponse({
    ok: true,
    registrationNumber: regNum,
    message: `Datensatz ${regNum} wurde gemäß DSGVO vollständig gelöscht.`
  });
}

