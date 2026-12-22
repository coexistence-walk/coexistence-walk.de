import {
  jsonResponse,
  verifyCsrfRequest,
  checkRateLimit,
  sha256Hex
} from '../../_lib/security.js';
import { logAudit } from '../../_lib/db.js';
import { sendNewsletterMail } from '../../_lib/newsletter-mail.js';

export async function onRequestPost({ request, env }) {
  if (!env?.DB) return jsonResponse({ ok: false, message: 'Datenbank nicht verbunden.' }, 503);

  const csrf = await verifyCsrfRequest(request, env);
  if (!csrf.ok) return jsonResponse({ ok: false, message: csrf.message }, csrf.status);

  const rate = await checkRateLimit(request, env, 'newsletter_action', 20, 900);
  if (!rate.allowed) return jsonResponse({ ok: false, message: 'Zu viele Anfragen.' }, 429);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, message: 'Ungültige Anfrage.' }, 400);
  }

  const action = String(body?.action || '').trim();
  const rawToken = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!/^[0-9a-f]{64}$/.test(rawToken)) {
    return jsonResponse({ ok: false, message: 'Ungültiger oder unvollständiger Link.' }, 400);
  }

  const nowIso = new Date().toISOString();

  if (action === 'verify') {
    const hash = await sha256Hex(`nl_verify:${rawToken}`);
    const row = await env.DB.prepare(
      'SELECT * FROM newsletter_subscribers WHERE verify_token_hash = ?'
    ).bind(hash).first();

    if (!row) {
      return jsonResponse({ ok: false, message: 'Dieser Bestätigungslink wurde bereits verwendet oder ist ungültig.' }, 404);
    }
    if (row.verify_token_expires_at && String(row.verify_token_expires_at) < nowIso) {
      await env.DB.prepare('DELETE FROM newsletter_subscribers WHERE id = ?').bind(row.id).run();
      return jsonResponse({ ok: false, message: 'Der Bestätigungslink ist abgelaufen. Bitte melde dich erneut an.' }, 410);
    }

    await env.DB.prepare(
      `UPDATE newsletter_subscribers
       SET status = 'subscribed', verified_at = ?, updated_at = ?,
           verify_token_hash = NULL, verify_token_expires_at = NULL
       WHERE id = ?`
    ).bind(nowIso, nowIso, row.id).run();

    await logAudit(env, null, 'newsletter', 'newsletter_verified', 'Double-Opt-In bestätigt');
    const updated = await env.DB.prepare('SELECT * FROM newsletter_subscribers WHERE id = ?').bind(row.id).first();
    await sendNewsletterMail(request, env, updated, 'welcome');

    return jsonResponse({
      ok: true,
      message: 'Deine E-Mail-Adresse wurde bestätigt – du bist jetzt für den COEXISTENCE WALK Newsletter angemeldet!'
    });
  }

  if (action === 'unsubscribe') {
    const hash = await sha256Hex(`nl_unsub:${rawToken}`);
    const row = await env.DB.prepare(
      'SELECT * FROM newsletter_subscribers WHERE unsubscribe_token_hash = ?'
    ).bind(hash).first();

    if (!row) {
      return jsonResponse({ ok: false, message: 'Dieser Abmeldelink ist ungültig oder deine Daten wurden bereits gelöscht.' }, 404);
    }

    await env.DB.prepare('DELETE FROM newsletter_subscribers WHERE id = ?').bind(row.id).run();
    await logAudit(env, null, 'newsletter', 'newsletter_unsubscribed', 'Abmeldung & DSGVO-Löschung');

    return jsonResponse({
      ok: true,
      message: 'Du wurdest erfolgreich vom Newsletter abgemeldet und deine E-Mail-Adresse wurde vollständig aus dem Verteiler gelöscht.'
    });
  }

  return jsonResponse({ ok: false, message: 'Unbekannte Aktion.' }, 400);
}

