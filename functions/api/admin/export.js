import { requireAdminSession, jsonResponse } from '../../_lib/security.js';
import { safeJsonArray, resolveItemTitles, logAudit } from '../../_lib/db.js';
import { buildAdminFilterQuery } from './registrations.js';

function sanitizeCsvCell(val, delimiter) {
  let str = val === null || val === undefined ? '' : String(val);
  str = str.replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  // Schutz vor CSV-Formel-Injection in Tabellenkalkulationen (Excel / LibreOffice)
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes('"') || str.includes(delimiter)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAdminSession(request, env);
  if (!auth.ok) {
    return jsonResponse({ ok: false, message: auth.message }, auth.status);
  }

  const url = new URL(request.url);
  const delimiter = url.searchParams.get('format') === 'comma' ? ',' : ';';
  const { whereSql, binds } = buildAdminFilterQuery(url.searchParams);

  const sql = `SELECT * FROM registrations ${whereSql} ORDER BY registration_number ASC`;
  const stmt = env.DB.prepare(sql);
  const res = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
  const rows = res?.results || [];

  const columns = [
    'Anmeldenummer',
    'Anmeldedatum',
    'Aktualisiert_am',
    'Anmeldestatus',
    'Teilnehmerstatus',
    'Wartelisten_Grund',
    'EMail_Verifizierungsstatus',
    'EMail_Verifiziert_am',
    'Check_in_Status',
    'Eingecheckt_am',
    'Anrede',
    'Akademischer_Titel',
    'Vorname',
    'Nachname',
    'E_Mail',
    'Telefonnummer',
    'Teilnahmeumfang',
    'Veranstaltungstage',
    'Programmpunkte',
    'Anreisedatum',
    'Abreisedatum',
    'Anreiseart',
    'Fahrgemeinschaft',
    'Hund_mitgebracht',
    'Anzahl_Hunde',
    'Teilnahmebedingungen_Version',
    'Teilnahmebedingungen_Zeitstempel',
    'Datenschutz_Version',
    'Datenschutz_Zeitstempel',
    'Teilnahmehinweise_Version',
    'Teilnahmehinweise_Zeitstempel',
    'Foto_Video_Einwilligung',
    'Foto_Video_Zeitstempel',
    'Newsletter_Einwilligung',
    'Newsletter_Zeitstempel',
    'Verifizierungsmail_Status',
    'Verifizierungsmail_Zeitstempel',
    'Bestaetigungsmail_Status',
    'Bestaetigungsmail_Zeitstempel',
    'Erinnerungsmail_Status',
    'Erinnerungsmail_Zeitstempel',
    'Webhook_Status',
    'Interne_Bemerkungen'
  ];

  const lines = [columns.map((c) => sanitizeCsvCell(c, delimiter)).join(delimiter)];

  for (const r of rows) {
    const days = safeJsonArray(r.selected_days_json).join(', ');
    const items = resolveItemTitles(safeJsonArray(r.selected_items_json)).join(' | ');
    const values = [
      r.registration_number,
      r.created_at,
      r.updated_at,
      r.registration_status,
      r.participant_status,
      r.waitlist_reason,
      r.email_verification_status,
      r.email_verified_at || '',
      r.checkin_status,
      r.checked_in_at || '',
      r.salutation,
      r.academic_title,
      r.first_name,
      r.last_name,
      r.email,
      r.phone,
      r.participation_scope === 'full' ? 'Gesamte Veranstaltung' : 'Einzelne Tage',
      days,
      items,
      r.arrival_date,
      r.departure_date,
      r.travel_mode,
      r.carpool_interest ? 'Ja' : 'Nein',
      r.brings_dog === 'yes' ? 'Ja' : 'Nein',
      r.dog_count,
      r.terms_version,
      r.terms_accepted_at,
      r.privacy_version,
      r.privacy_acknowledged_at,
      r.org_notes_version,
      r.org_notes_acknowledged_at,
      r.consent_media ? 'Ja' : 'Nein',
      r.consent_media_at || '',
      r.consent_newsletter ? 'Ja' : 'Nein',
      r.consent_newsletter_at || '',
      r.verification_mail_status,
      r.verification_mail_sent_at || '',
      r.confirmation_mail_status,
      r.confirmation_mail_sent_at || '',
      r.reminder_mail_status,
      r.reminder_mail_sent_at || '',
      r.webhook_status,
      r.internal_notes
    ];
    lines.push(values.map((v) => sanitizeCsvCell(v, delimiter)).join(delimiter));
  }

  await logAudit(env, null, 'admin', 'csv_export', `rows=${rows.length}`);

  const stamp = new Date().toISOString().slice(0, 10);
  const csvBody = '\uFEFF' + lines.join('\r\n') + '\r\n';

  return new Response(csvBody, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="coexistence-walk-2027-teilnehmer-${stamp}.csv"`,
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    }
  });
}

