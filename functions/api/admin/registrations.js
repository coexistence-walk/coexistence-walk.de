import { VALID_DAY_DATES, PROGRAM_CATALOG } from '../../_lib/program-catalog.js';
import { jsonResponse, requireAdminSession } from '../../_lib/security.js';
import { computeAvailability, serializeParticipantAdmin } from '../../_lib/db.js';

export function buildAdminFilterQuery(searchParams) {
  const conditions = [];
  const binds = [];

  const q = (searchParams.get('q') || '').trim();
  if (q) {
    const escaped = q.replace(/[\\%_]/g, (m) => `\\${m}`);
    const like = `%${escaped}%`;
    conditions.push(
      `(registration_number LIKE ? ESCAPE '\\' OR first_name LIKE ? ESCAPE '\\' OR last_name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')`
    );
    binds.push(like, like, like, like, like);
  }

  const status = (searchParams.get('status') || '').trim();
  if (['eingegangen', 'bestaetigt', 'warteliste', 'storniert'].includes(status)) {
    conditions.push('participant_status = ?');
    binds.push(status);
  }

  const verification = (searchParams.get('verification') || '').trim();
  if (['pending', 'verified'].includes(verification)) {
    conditions.push('email_verification_status = ?');
    binds.push(verification);
  }

  const checkin = (searchParams.get('checkin') || '').trim();
  if (['ausstehend', 'eingecheckt', 'nicht_erschienen'].includes(checkin)) {
    conditions.push('checkin_status = ?');
    binds.push(checkin);
  }

  const day = (searchParams.get('day') || '').trim();
  if (VALID_DAY_DATES.has(day)) {
    conditions.push(`selected_days_json LIKE ? ESCAPE '\\'`);
    binds.push(`%"${day}"%`);
  }

  const scope = (searchParams.get('scope') || '').trim();
  if (scope === 'full' || scope === 'single_days') {
    conditions.push('participation_scope = ?');
    binds.push(scope);
  }

  const dog = (searchParams.get('dog') || '').trim();
  if (dog === 'yes' || dog === 'no') {
    conditions.push('brings_dog = ?');
    binds.push(dog);
  }

  const consentMedia = (searchParams.get('consentMedia') || '').trim();
  if (consentMedia === '1' || consentMedia === '0') {
    conditions.push('consent_media = ?');
    binds.push(Number(consentMedia));
  }

  const consentNewsletter = (searchParams.get('consentNewsletter') || '').trim();
  if (consentNewsletter === '1' || consentNewsletter === '0') {
    conditions.push('consent_newsletter = ?');
    binds.push(Number(consentNewsletter));
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return { whereSql, binds };
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAdminSession(request, env);
  if (!auth.ok) {
    return jsonResponse({ ok: false, message: auth.message }, auth.status);
  }

  const url = new URL(request.url);
  const availability = await computeAvailability(env);

  const { whereSql, binds } = buildAdminFilterQuery(url.searchParams);
  const sql = `SELECT * FROM registrations ${whereSql} ORDER BY created_at DESC LIMIT 1000`;
  const stmt = env.DB.prepare(sql);
  const res = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
  const rows = res?.results || [];

  // Gesamtstatistik über alle Datensätze
  const statsRow = await env.DB.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN participant_status = 'bestaetigt' THEN 1 ELSE 0 END) AS confirmed,
       SUM(CASE WHEN participant_status = 'eingegangen' THEN 1 ELSE 0 END) AS received,
       SUM(CASE WHEN participant_status = 'warteliste' THEN 1 ELSE 0 END) AS waitlisted,
       SUM(CASE WHEN participant_status = 'storniert' THEN 1 ELSE 0 END) AS cancelled,
       SUM(CASE WHEN email_verification_status = 'verified' THEN 1 ELSE 0 END) AS verified,
       SUM(CASE WHEN checkin_status = 'eingecheckt' AND participant_status != 'storniert' THEN 1 ELSE 0 END) AS checkedIn,
       SUM(CASE WHEN participant_status IN ('eingegangen', 'bestaetigt') THEN dog_count ELSE 0 END) AS activeDogs,
       SUM(CASE WHEN consent_media = 1 AND participant_status != 'storniert' THEN 1 ELSE 0 END) AS mediaConsents,
       SUM(CASE WHEN consent_newsletter = 1 AND participant_status != 'storniert' THEN 1 ELSE 0 END) AS newsletterConsents
     FROM registrations`
  ).first();

  return jsonResponse({
    ok: true,
    items: rows.map(serializeParticipantAdmin),
    stats: {
      total: Number(statsRow?.total) || 0,
      confirmed: Number(statsRow?.confirmed) || 0,
      received: Number(statsRow?.received) || 0,
      waitlisted: Number(statsRow?.waitlisted) || 0,
      cancelled: Number(statsRow?.cancelled) || 0,
      verified: Number(statsRow?.verified) || 0,
      checkedIn: Number(statsRow?.checkedIn) || 0,
      activeDogs: Number(statsRow?.activeDogs) || 0,
      mediaConsents: Number(statsRow?.mediaConsents) || 0,
      newsletterConsents: Number(statsRow?.newsletterConsents) || 0
    },
    availability,
    program: PROGRAM_CATALOG
  });
}

