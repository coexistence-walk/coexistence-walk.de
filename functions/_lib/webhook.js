import { hmacSha256Hex } from './security.js';
import { serializeParticipantPublic } from './db.js';

export async function dispatchN8nWebhook(env, eventName, row, extra = {}) {
  const url = (env?.N8N_WEBHOOK_URL || '').trim();
  if (!url) {
    return { ok: true, status: 'disabled' };
  }

  const nowIso = new Date().toISOString();
  const unixTs = Math.floor(Date.now() / 1000);
  const payloadObj = {
    event: eventName,
    eventId: crypto.randomUUID(),
    timestamp: nowIso,
    project: 'COEXISTENCE WALK 2027',
    registration: row ? serializeParticipantPublic(row) : null,
    ...extra
  };
  const bodyStr = JSON.stringify(payloadObj);

  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'User-Agent': 'CoexistenceWalk2027-Webhook/1.0',
    'X-CW-Webhook-Event': eventName,
    'X-CW-Webhook-Timestamp': String(unixTs)
  };

  if (env?.N8N_WEBHOOK_SECRET) {
    const sig = await hmacSha256Hex(env.N8N_WEBHOOK_SECRET, `${unixTs}.${bodyStr}`);
    headers['X-CW-Webhook-Signature'] = `sha256=${sig}`;
  }

  let status = 'failed';
  let errText = '';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: bodyStr,
      signal: AbortSignal.timeout(5000)
    });
    if (res.ok) {
      status = 'sent';
    } else {
      errText = `n8n HTTP ${res.status}`;
    }
  } catch (err) {
    errText = String(err?.message || err).slice(0, 180);
  }

  if (env?.DB && row?.id && eventName !== 'registration.deleted') {
    try {
      await env.DB.prepare(
        `UPDATE registrations
         SET webhook_status = ?,
             webhook_sent_at = CASE WHEN ? = 'sent' THEN ? ELSE webhook_sent_at END,
             last_webhook_error = ?
         WHERE id = ?`
      ).bind(status, status, nowIso, errText, row.id).run();
    } catch {
      // ignore webhook status persistence error
    }
  }

  return { ok: status === 'sent', status, error: errText };
}

