import { PROGRAM_CATALOG } from '../../_lib/program-catalog.js';
import { jsonResponse, issueCsrfToken } from '../../_lib/security.js';
import { computeAvailability } from '../../_lib/db.js';

export async function onRequestGet({ request, env }) {
  const csrf = await issueCsrfToken(request, env);
  const headers = {};
  if (csrf.ok && csrf.cookie) {
    headers['Set-Cookie'] = csrf.cookie;
  }

  let availability = null;
  let dbReady = false;
  if (env?.DB) {
    try {
      availability = await computeAvailability(env);
      dbReady = true;
    } catch {
      dbReady = false;
    }
  }

  const siteKey = (env?.TURNSTILE_SITE_KEY || '').trim();
  const mailConfigured = Boolean((env?.EMAIL_PROVIDER || '').trim());

  return jsonResponse(
    {
      ok: true,
      csrfToken: csrf.ok ? csrf.token : '',
      csrfReady: csrf.ok,
      dbReady,
      mailConfigured,
      turnstile: {
        enabled: Boolean(siteKey),
        siteKey
      },
      legalVersions: PROGRAM_CATALOG.legalVersions,
      program: PROGRAM_CATALOG,
      availability
    },
    200,
    headers
  );
}

