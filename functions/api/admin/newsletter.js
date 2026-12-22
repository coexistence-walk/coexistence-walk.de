import { jsonResponse, requireAdminSession, verifyCsrfRequest } from '../../_lib/security.js';
import { logAudit } from '../../_lib/db.js';

function sanitizeCsvCell(val, delimiter = ';') {
  let str = val === null || val === undefined ? '' : String(val).replace(/[\r\n]+/g, ' ');
  if (/^[=+\-@\t]/.test(str)) str = `'${str}`;
  if (str.includes('"') || str.includes(delimiter)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAdminSession(request, env);
  if (!auth.ok) return jsonResponse({ ok: false, message: auth.message }, auth.status);

  const url = new URL(request.url);
  const status = (url.searchParams.get('status') || '').trim();
  const q = (url.searchParams.get('q') || '').trim();
  const asCsv = url.searchParams.get('export') === 'csv';

  const conditions = [];
  const binds = [];
  if (['pending', 'subscribed', 'unsubscribed'].includes(status)) {
    conditions.push('status = ?');
    binds.push(status);
  }
  if (q) {
    const esc = q.replace(/[\\%_]/g, (m) => `\\${m}`);
    const like = `%${esc}%`;
    conditions.push(`(email LIKE ? ESCAPE '\\' OR first_name LIKE ? ESCAPE '\\')`);
    binds.push(like, like);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  let rows = [];
  try {
    const stmt = env.DB.prepare(`SELECT * FROM newsletter_subscribers ${whereSql} ORDER BY created_at DESC LIMIT 2000`);
    const res = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
    rows = res?.results || [];
  } catch {
    return jsonResponse({
      ok: true,
      tableReady: false,
      items: [],
      stats: { total: 0, subscribed: 0, pending: 0 }
    });
  }

  if (asCsv) {
    const cols = ['E_Mail', 'Vorname', 'Status', 'Angemeldet_am', 'Verifiziert_am', 'Datenschutz_Version', 'Mail_Status'];
    const lines = [cols.join(';')];
    for (const r of rows) {
      lines.push(
        [r.email, r.first_name, r.status, r.created_at, r.verified_at || '', r.privacy_version, r.mail_status]
          .map((v) => sanitizeCsvCell(v, ';'))
          .join(';')
      );
    }
    await logAudit(env, null, 'admin', 'newsletter_csv_export', `rows=${rows.length}`);
    const stamp = new Date().toISOString().slice(0, 10);
    return new Response('\uFEFF' + lines.join('\r\n') + '\r\n', {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="coexistence-walk-newsletter-${stamp}.csv"`,
        'Cache-Control': 'no-store'
      }
    });
  }

  const statsRow = await env.DB.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN status = 'subscribed' THEN 1 ELSE 0 END) AS subscribed,
       SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending
     FROM newsletter_subscribers`
  ).first();

  return jsonResponse({
    ok: true,
    tableReady: true,
    items: rows.map((r) => ({
      id: r.id,
      email: r.email,
      firstName: r.first_name,
      status: r.status,
      createdAt: r.created_at,
      verifiedAt: r.verified_at,
      privacyVersion: r.privacy_version,
      mailStatus: r.mail_status
    })),
    stats: {
      total: Number(statsRow?.total) || 0,
      subscribed: Number(statsRow?.subscribed) || 0,
      pending: Number(statsRow?.pending) || 0
    }
  });
}

export async function onRequestDelete({ request, env }) {
  const auth = await requireAdminSession(request, env);
  if (!auth.ok) return jsonResponse({ ok: false, message: auth.message }, auth.status);

  const csrf = await verifyCsrfRequest(request, env);
  if (!csrf.ok) return jsonResponse({ ok: false, message: csrf.message }, csrf.status);

  const id = (new URL(request.url).searchParams.get('id') || '').trim();
  if (!id) return jsonResponse({ ok: false, message: 'ID fehlt.' }, 400);

  await env.DB.prepare('DELETE FROM newsletter_subscribers WHERE id = ?').bind(id).run();
  await logAudit(env, null, 'admin', 'newsletter_deleted', 'Newsletter-Eintrag gemäß DSGVO gelöscht');
  return jsonResponse({ ok: true, message: 'Newsletter-Eintrag wurde gemäß DSGVO gelöscht.' });
}

