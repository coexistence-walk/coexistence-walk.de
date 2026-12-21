import {
  jsonResponse,
  issueCsrfToken,
  verifyCsrfRequest,
  checkRateLimit,
  verifyAdminPassword,
  createAdminSession,
  requireAdminSession,
  destroyAdminSession
} from '../../_lib/security.js';
import { logAudit } from '../../_lib/db.js';

export async function onRequestGet({ request, env }) {
  const csrf = await issueCsrfToken(request, env);
  const headers = {};
  if (csrf.ok && csrf.cookie) {
    headers['Set-Cookie'] = csrf.cookie;
  }

  const adminConfigured = Boolean((env?.ADMIN_PASSWORD_HASH || '').trim());
  const dbReady = Boolean(env?.DB);
  let authenticated = false;

  if (dbReady && adminConfigured) {
    const sess = await requireAdminSession(request, env);
    authenticated = sess.ok;
  }

  return jsonResponse(
    {
      ok: true,
      authenticated,
      adminConfigured,
      dbReady,
      mailConfigured: Boolean((env?.EMAIL_PROVIDER || '').trim()),
      webhookConfigured: Boolean((env?.N8N_WEBHOOK_URL || '').trim()),
      csrfToken: csrf.ok ? csrf.token : ''
    },
    200,
    headers
  );
}

export async function onRequestPost({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ ok: false, message: 'Datenbank (Cloudflare D1) ist nicht verbunden.' }, 503);
  }
  const storedHash = (env?.ADMIN_PASSWORD_HASH || '').trim();
  if (!storedHash) {
    return jsonResponse(
      {
        ok: false,
        message: 'ADMIN_PASSWORD_HASH ist in den Umgebungsvariablen noch nicht konfiguriert.'
      },
      503
    );
  }

  const csrfCheck = await verifyCsrfRequest(request, env);
  if (!csrfCheck.ok) {
    return jsonResponse({ ok: false, message: csrfCheck.message }, csrfCheck.status);
  }

  const rate = await checkRateLimit(request, env, 'admin_login', 5, 900);
  if (!rate.allowed) {
    return jsonResponse(
      {
        ok: false,
        message: `Zu viele fehlgeschlagene Anmeldeversuche. Bitte warte ${Math.ceil(rate.retryAfterSeconds / 60)} Minute(n).`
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

  const password = typeof body?.password === 'string' ? body.password : '';
  const valid = await verifyAdminPassword(password, storedHash);
  if (!valid) {
    await logAudit(env, null, 'admin_auth', 'login_failed', 'Ungültiges Passwort');
    return jsonResponse({ ok: false, message: 'Ungültige Zugangsdaten.' }, 401);
  }

  const session = await createAdminSession(request, env);
  const csrf = await issueCsrfToken(request, env);
  const cookies = [session.cookie];
  if (csrf.ok && csrf.cookie) cookies.push(csrf.cookie);

  await logAudit(env, null, 'admin', 'login_success', 'Admin-Sitzung gestartet');

  return jsonResponse(
    {
      ok: true,
      authenticated: true,
      expiresAt: session.expiresAt,
      csrfToken: csrf.ok ? csrf.token : ''
    },
    200,
    { 'Set-Cookie': cookies }
  );
}

export async function onRequestDelete({ request, env }) {
  const csrfCheck = await verifyCsrfRequest(request, env);
  if (!csrfCheck.ok) {
    return jsonResponse({ ok: false, message: csrfCheck.message }, csrfCheck.status);
  }
  const clearCookie = await destroyAdminSession(request, env);
  await logAudit(env, null, 'admin', 'logout', 'Admin-Sitzung beendet');
  return jsonResponse(
    { ok: true, authenticated: false, message: 'Erfolgreich abgemeldet.' },
    200,
    { 'Set-Cookie': clearCookie }
  );
}

