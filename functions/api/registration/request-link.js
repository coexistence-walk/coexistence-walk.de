import {
  jsonResponse,
  verifyCsrfRequest,
  checkRateLimit,
  verifyTurnstile,
  generateSecureToken,
  sha256Hex
} from '../../_lib/security.js';
import { validateEmailOnly } from '../../_lib/validation.js';
import { getUnverifiedTtlHours, logAudit } from '../../_lib/db.js';
import { sendParticipantMail } from '../../_lib/mail.js';

export async function onRequestPost({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ ok: false, message: 'Datenbank nicht verbunden.' }, 503);
  }
  if (!(env?.EMAIL_PROVIDER || '').trim()) {
    return jsonResponse(
      {
        ok: false,
        message: 'Der automatische E-Mail-Versand ist derzeit nicht konfiguriert. Bitte wende dich direkt an info@coexistence-walk.de.'
      },
      503
    );
  }

  const csrfCheck = await verifyCsrfRequest(request, env);
  if (!csrfCheck.ok) {
    return jsonResponse({ ok: false, message: csrfCheck.message }, csrfCheck.status);
  }

  const rate = await checkRateLimit(request, env, 'register_request_link', 4, 900);
  if (!rate.allowed) {
    return jsonResponse(
      {
        ok: false,
        message: 'Zu viele Anforderungen in kurzer Zeit. Bitte warte einige Minuten und versuche es erneut.'
      },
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

  const emailCheck = validateEmailOnly(body?.email);
  if (!emailCheck.ok) {
    return jsonResponse({ ok: false, message: emailCheck.message, errors: { email: emailCheck.message } }, 422);
  }

  const turnstileCheck = await verifyTurnstile(request, env, body?.turnstileToken);
  if (!turnstileCheck.ok) {
    return jsonResponse(
      { ok: false, message: turnstileCheck.message, errors: { turnstileToken: turnstileCheck.message } },
      turnstileCheck.status || 400
    );
  }

  const row = await env.DB.prepare(
    `SELECT * FROM registrations
     WHERE email_normalized = ? AND participant_status != 'storniert'`
  ).bind(emailCheck.email).first();

  if (row) {
    const now = new Date();
    const nowIso = now.toISOString();
    const rawManageToken = generateSecureToken(32);
    const manageTokenHash = await sha256Hex(`manage:${rawManageToken}`);

    let rawVerifyToken = '';
    if (row.email_verification_status === 'pending') {
      rawVerifyToken = generateSecureToken(32);
      const verifyTokenHash = await sha256Hex(`verify:${rawVerifyToken}`);
      const expiresIso = new Date(now.getTime() + getUnverifiedTtlHours(env) * 3600 * 1000).toISOString();
      await env.DB.prepare(
        `UPDATE registrations
         SET manage_token_hash = ?, verify_token_hash = ?, verify_token_expires_at = ?, updated_at = ?
         WHERE id = ?`
      ).bind(manageTokenHash, verifyTokenHash, expiresIso, nowIso, row.id).run();
    } else {
      await env.DB.prepare(
        `UPDATE registrations SET manage_token_hash = ?, updated_at = ? WHERE id = ?`
      ).bind(manageTokenHash, nowIso, row.id).run();
    }

    const updatedRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(row.id).first();
    await sendParticipantMail(request, env, updatedRow, 'manage_link', {
      rawManageToken,
      rawVerifyToken
    });
    await logAudit(env, row.registration_number, 'participant', 'manage_link_reissued', 'Neuer Verwaltungslink angefordert');
  }

  // Einheitliche Antwort verhindert das Ausspähen registrierter E-Mail-Adressen (E-Mail-Enumeration)
  return jsonResponse({
    ok: true,
    message:
      'Sofern für diese E-Mail-Adresse eine aktive Anmeldung vorliegt, haben wir dir soeben einen neuen persönlichen Zugangslink zugesendet. Bitte prüfe auch deinen Spam-Ordner.'
  });
}

