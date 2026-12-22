import { getPublicBaseUrl } from './security.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapNewsletterHtml(title, innerHtml) {
  return `<!doctype html>
<html lang="de">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:24px;background:#f4efe4;color:#252d21;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;">
  <div style="max-width:620px;margin:0 auto;background:#faf8f2;border:1px solid #d9d4c6;border-radius:2px;overflow:hidden;">
    <div style="background:#171d14;color:#faf8f2;padding:20px 24px;border-bottom:3px solid #d4a34b;">
      <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#f3dfa2;">COEXISTENCE WALK · Newsletter</div>
      <h1 style="margin:6px 0 0;font-size:22px;font-family:Georgia,serif;font-weight:600;color:#faf8f2;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;">${innerHtml}</div>
    <div style="padding:16px 24px;background:#ede8dc;border-top:1px solid #d9d4c6;font-size:13px;color:#50594a;">
      COEXISTENCE WALK – Gemeinsam Gehen für den Wolf · <a href="mailto:info@coexistence-walk.de" style="color:#334226;">info@coexistence-walk.de</a>
    </div>
  </div>
</body>
</html>`;
}

async function dispatchProviderMail(env, { to, toName, subject, text, html }) {
  const provider = String(env?.EMAIL_PROVIDER || '').trim().toLowerCase();
  const fromEmail = (env?.EMAIL_FROM || 'anmeldung@coexistence-walk.de').trim();
  const fromName = (env?.EMAIL_FROM_NAME || 'COEXISTENCE WALK 2027').trim();
  const replyTo = (env?.EMAIL_REPLY_TO || 'info@coexistence-walk.de').trim();

  if (!provider) {
    return { ok: false, status: 'unconfigured', error: 'EMAIL_PROVIDER ist nicht konfiguriert.' };
  }

  try {
    if (provider === 'brevo') {
      const apiKey = (env?.BREVO_API_KEY || '').trim();
      if (!apiKey) return { ok: false, status: 'unconfigured', error: 'BREVO_API_KEY fehlt.' };
      const res = await fetch(env?.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: { name: fromName, email: fromEmail },
          to: [{ email: to, name: toName || to }],
          replyTo: { email: replyTo, name: fromName },
          subject,
          textContent: text,
          htmlContent: html
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) return { ok: false, status: 'failed', error: `Brevo HTTP ${res.status}` };
      return { ok: true, status: 'sent', error: '' };
    }
    if (provider === 'resend') {
      const apiKey = (env?.RESEND_API_KEY || '').trim();
      if (!apiKey) return { ok: false, status: 'unconfigured', error: 'RESEND_API_KEY fehlt.' };
      const res = await fetch(env?.RESEND_API_URL || 'https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: `${fromName} <${fromEmail}>`, to: [to], reply_to: replyTo, subject, text, html }),
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) return { ok: false, status: 'failed', error: `Resend HTTP ${res.status}` };
      return { ok: true, status: 'sent', error: '' };
    }
    if (provider === 'webhook') {
      const webhookUrl = (env?.EMAIL_WEBHOOK_URL || '').trim();
      if (!webhookUrl) return { ok: false, status: 'unconfigured', error: 'EMAIL_WEBHOOK_URL fehlt.' };
      const headers = { 'Content-Type': 'application/json' };
      if (env?.EMAIL_WEBHOOK_SECRET) headers['Authorization'] = `Bearer ${env.EMAIL_WEBHOOK_SECRET}`;
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          from: { email: fromEmail, name: fromName },
          replyTo,
          to: { email: to, name: toName || to },
          subject,
          text,
          html
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) return { ok: false, status: 'failed', error: `Mail-Webhook HTTP ${res.status}` };
      return { ok: true, status: 'sent', error: '' };
    }
    return { ok: false, status: 'unconfigured', error: `Unbekannter EMAIL_PROVIDER: ${provider}` };
  } catch (err) {
    return { ok: false, status: 'failed', error: String(err?.message || err).slice(0, 200) };
  }
}

export async function sendNewsletterMail(request, env, subscriber, type, tokens = {}) {
  const baseUrl = getPublicBaseUrl(request, env);
  const greeting = subscriber.first_name ? `Hallo ${subscriber.first_name},` : 'Hallo,';
  const verifyLink = tokens.rawVerifyToken
    ? `${baseUrl}/newsletter?aktion=bestaetigen&token=${encodeURIComponent(tokens.rawVerifyToken)}`
    : '';
  const unsubLink = tokens.rawUnsubToken
    ? `${baseUrl}/newsletter?aktion=abmelden&token=${encodeURIComponent(tokens.rawUnsubToken)}`
    : '';

  let subject = '';
  let text = '';
  let html = '';

  if (type === 'verify') {
    subject = 'Bitte bestätige deine Newsletter-Anmeldung – COEXISTENCE WALK';
    text = [
      greeting,
      '',
      'vielen Dank für dein Interesse an Neuigkeiten rund um den COEXISTENCE WALK.',
      'Bitte bestätige deine E-Mail-Adresse über folgenden Link (Double-Opt-In):',
      verifyLink,
      '',
      'Falls du diese Anmeldung nicht selbst ausgelöst hast, ignoriere diese Nachricht bitte.',
      '',
      ...(unsubLink ? ['Jederzeit abmelden / Daten löschen:', unsubLink, ''] : []),
      'Herzliche Grüße',
      'Dein Team vom COEXISTENCE WALK'
    ].join('\n');
    html = wrapNewsletterHtml(
      'Newsletter-Anmeldung bestätigen',
      `<p>${escapeHtml(greeting)}</p>
       <p>vielen Dank für dein Interesse an Neuigkeiten, Programmhinweisen und künftigen Veranstaltungen des <strong>COEXISTENCE WALK</strong>.</p>
       <p style="margin:22px 0;">
         <a href="${escapeHtml(verifyLink)}" style="display:inline-block;padding:12px 20px;background:#334226;color:#ffffff;text-decoration:none;font-weight:700;border-radius:2px;">Newsletter-Anmeldung jetzt bestätigen</a>
       </p>
       <p style="font-size:13px;color:#50594a;word-break:break-all;">Direktlink: <a href="${escapeHtml(verifyLink)}" style="color:#334226;">${escapeHtml(verifyLink)}</a></p>
       ${unsubLink ? `<p style="font-size:13px;color:#50594a;margin-top:18px;">Abmelden &amp; Daten löschen: <a href="${escapeHtml(unsubLink)}" style="color:#334226;">${escapeHtml(unsubLink)}</a></p>` : ''}`
    );
  } else {
    subject = 'Willkommen im COEXISTENCE WALK Newsletter';
    text = [
      greeting,
      '',
      'deine Anmeldung zum COEXISTENCE WALK Newsletter wurde erfolgreich bestätigt.',
      'Du kannst dich jederzeit über deinen persönlichen Abmeldelink wieder abmelden.',
      '',
      'Herzliche Grüße',
      'Dein Team vom COEXISTENCE WALK'
    ].join('\n');
    html = wrapNewsletterHtml(
      'Newsletter-Anmeldung bestätigt',
      `<p>${escapeHtml(greeting)}</p>
       <p>deine E-Mail-Adresse wurde erfolgreich bestätigt. Du erhältst künftig Neuigkeiten und Programmhinweise rund um den <strong>COEXISTENCE WALK</strong>.</p>
       <p style="font-size:13px;color:#50594a;">Du kannst deine Einwilligung jederzeit über den Abmeldelink oder per E-Mail an <a href="mailto:info@coexistence-walk.de" style="color:#334226;">info@coexistence-walk.de</a> widerrufen.</p>`
    );
  }

  const res = await dispatchProviderMail(env, {
    to: subscriber.email,
    toName: subscriber.first_name || subscriber.email,
    subject,
    text,
    html
  });

  if (env?.DB && subscriber?.id) {
    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE newsletter_subscribers
       SET mail_status = ?,
           mail_sent_at = CASE WHEN ? = 'sent' THEN ? ELSE mail_sent_at END,
           last_mail_error = ?
       WHERE id = ?`
    ).bind(res.status, res.status, nowIso, res.error, subscriber.id).run();
  }

  return res;
}

