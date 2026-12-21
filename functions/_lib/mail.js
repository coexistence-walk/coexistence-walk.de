import { getPublicBaseUrl } from './security.js';
import { formatProgramSelectionSummary, safeJsonArray } from './db.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STATUS_LABELS = {
  eingegangen: 'Eingegangen (E-Mail-Bestätigung ausstehend)',
  bestaetigt: 'Bestätigt',
  warteliste: 'Warteliste',
  storniert: 'Storniert'
};

const TRAVEL_LABELS = {
  '': 'Keine Angabe',
  pkw: 'PKW',
  bahn: 'Bahn',
  fahrrad: 'Fahrrad',
  zu_fuss: 'Zu Fuß',
  sonstiges: 'Sonstiges'
};

function buildGreeting(row) {
  const parts = ['Hallo'];
  if (row.academic_title) parts.push(row.academic_title);
  parts.push(row.first_name, row.last_name);
  return `${parts.join(' ')},`;
}

function buildProgramTextAndHtml(row) {
  const days = safeJsonArray(row.selected_days_json);
  const items = safeJsonArray(row.selected_items_json);
  const summary = formatProgramSelectionSummary(days, items);
  const scopeLabel =
    row.participation_scope === 'full'
      ? 'Gesamte Veranstaltung (11.–18. Juni 2027)'
      : 'Einzelne Veranstaltungstage & Programmpunkte';

  const textLines = [`Teilnahmeumfang: ${scopeLabel}`];
  const htmlBlocks = [`<p><strong>Teilnahmeumfang:</strong> ${escapeHtml(scopeLabel)}</p><ul>`];

  for (const day of summary) {
    textLines.push(`- ${day.weekday}, ${day.dateLabel}: ${day.dayTitle}`);
    for (const itemTitle of day.items) {
      textLines.push(`    • ${itemTitle}`);
    }
    const subItemsHtml = day.items.map((t) => `<li>${escapeHtml(t)}</li>`).join('');
    htmlBlocks.push(
      `<li><strong>${escapeHtml(day.weekday)}, ${escapeHtml(day.dateLabel)} – ${escapeHtml(day.dayTitle)}</strong>` +
      (subItemsHtml ? `<ul>${subItemsHtml}</ul>` : '') +
      `</li>`
    );
  }
  htmlBlocks.push('</ul>');

  const dogText = row.brings_dog === 'yes' ? `Ja (${row.dog_count})` : 'Nein';
  textLines.push(`Anreiseart: ${TRAVEL_LABELS[row.travel_mode] || 'Keine Angabe'}`);
  if (row.arrival_date || row.departure_date) {
    textLines.push(`Reisezeitraum: ${row.arrival_date || '–'} bis ${row.departure_date || '–'}`);
  }
  textLines.push(`Fahrgemeinschaft: ${row.carpool_interest ? 'Ja, Interesse' : 'Nein'}`);
  textLines.push(`Hund wird mitgebracht: ${dogText}`);

  htmlBlocks.push(
    `<p><strong>Anreise &amp; Organisation:</strong><br>` +
    `Anreiseart: ${escapeHtml(TRAVEL_LABELS[row.travel_mode] || 'Keine Angabe')}<br>` +
    (row.arrival_date || row.departure_date
      ? `Reisezeitraum: ${escapeHtml(row.arrival_date || '–')} bis ${escapeHtml(row.departure_date || '–')}<br>`
      : '') +
    `Interesse an Fahrgemeinschaft: ${row.carpool_interest ? 'Ja' : 'Nein'}<br>` +
    `Hund wird mitgebracht: ${escapeHtml(dogText)}</p>`
  );

  return {
    text: textLines.join('\n'),
    html: htmlBlocks.join('\n')
  };
}

function wrapHtmlEmail(title, innerHtml) {
  return `<!doctype html>
<html lang="de">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:24px;background:#f4efe4;color:#252d21;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;">
  <div style="max-width:640px;margin:0 auto;background:#faf8f2;border:1px solid #d9d4c6;border-radius:4px;overflow:hidden;">
    <div style="background:#171d14;color:#faf8f2;padding:20px 24px;border-bottom:3px solid #d4a34b;">
      <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#f3dfa2;">COEXISTENCE WALK 2027 · 11.–18. Juni 2027 · Schleiden-Gemünd</div>
      <h1 style="margin:6px 0 0;font-size:22px;font-family:Georgia,serif;font-weight:600;color:#faf8f2;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;">
      ${innerHtml}
    </div>
    <div style="padding:16px 24px;background:#ede8dc;border-top:1px solid #d9d4c6;font-size:13px;color:#50594a;">
      COEXISTENCE WALK – Gemeinsam Gehen für den Wolf · Interessengemeinschaft Coexistence Walk<br>
      Kontakt: <a href="mailto:info@coexistence-walk.de" style="color:#334226;">info@coexistence-walk.de</a> ·
      <a href="https://www.coexistence-walk.de/" style="color:#334226;">www.coexistence-walk.de</a>
    </div>
  </div>
</body>
</html>`;
}

function buildMailContent(request, env, row, templateType, tokens = {}) {
  const baseUrl = getPublicBaseUrl(request, env);
  const greeting = buildGreeting(row);
  const prog = buildProgramTextAndHtml(row);
  const statusLabel = STATUS_LABELS[row.participant_status] || row.participant_status;

  const verifyLink = tokens.rawVerifyToken
    ? `${baseUrl}/anmeldung-2027?aktion=verifizieren&token=${encodeURIComponent(tokens.rawVerifyToken)}`
    : '';
  const manageLink = tokens.rawManageToken
    ? `${baseUrl}/anmeldung-2027?aktion=verwalten&token=${encodeURIComponent(tokens.rawManageToken)}`
    : '';

  if (templateType === 'verification') {
    const subject = `[${row.registration_number}] Bitte bestätige deine E-Mail-Adresse – COEXISTENCE WALK 2027`;
    const waitlistNote =
      row.participant_status === 'warteliste'
        ? `Hinweis zur Kapazität: Aufgrund der aktuellen Auslastung (${row.waitlist_reason || 'Kapazitätsgrenze erreicht'}) wird deine Anmeldung nach der E-Mail-Bestätigung zunächst auf der Warteliste geführt.`
        : 'Nach Bestätigung deiner E-Mail-Adresse prüfen wir automatisch die Platzverfügbarkeit und senden dir deine verbindliche Teilnahmebestätigung.';

    const text = [
      greeting,
      '',
      `vielen Dank für deine Anmeldung zum COEXISTENCE WALK 2027 – Wolfstage in der Eifel (11.–18. Juni 2027 in Schleiden-Gemünd).`,
      `Deine Anmeldenummer lautet: ${row.registration_number}`,
      '',
      'WICHTIG – Bitte bestätige jetzt deine E-Mail-Adresse über folgenden Link:',
      verifyLink,
      '',
      waitlistNote,
      '',
      prog.text,
      '',
      ...(manageLink
        ? [
            'Persönlicher Link zur späteren Änderung, Stornierung oder Datenlöschung (bitte vertraulich aufbewahren):',
            manageLink,
            ''
          ]
        : []),
      'Falls du diese Anmeldung nicht selbst ausgelöst hast, ignoriere diese E-Mail bitte – unverifizierte Anmeldungen werden automatisch gelöscht.',
      '',
      'Herzliche Grüße',
      'Dein Team vom COEXISTENCE WALK 2027'
    ].join('\n');

    const html = wrapHtmlEmail(
      'Bitte E-Mail-Adresse bestätigen',
      `<p>${escapeHtml(greeting)}</p>
       <p>vielen Dank für deine Anmeldung zum <strong>COEXISTENCE WALK 2027 – Wolfstage in der Eifel</strong> (11.–18. Juni 2027 in Schleiden-Gemünd).</p>
       <p style="padding:12px 16px;background:#f4efe4;border-left:3px solid #d4a34b;">
         <strong>Anmeldenummer:</strong> ${escapeHtml(row.registration_number)}<br>
         <strong>Aktueller Status:</strong> ${escapeHtml(statusLabel)}
       </p>
       <p>Bitte bestätige deine E-Mail-Adresse mit einem Klick auf den folgenden Button, um deine Anmeldung abzuschließen:</p>
       <p style="margin:22px 0;">
         <a href="${escapeHtml(verifyLink)}" style="display:inline-block;padding:12px 20px;background:#334226;color:#ffffff;text-decoration:none;font-weight:700;border-radius:4px;">E-Mail-Adresse jetzt bestätigen</a>
       </p>
       <p style="font-size:13px;color:#50594a;word-break:break-all;">Direktlink: <a href="${escapeHtml(verifyLink)}" style="color:#334226;">${escapeHtml(verifyLink)}</a></p>
       <p>${escapeHtml(waitlistNote)}</p>
       <hr style="border:0;border-top:1px solid #d9d4c6;margin:20px 0;">
       ${prog.html}
       ${manageLink ? `<hr style="border:0;border-top:1px solid #d9d4c6;margin:20px 0;"><p><strong>Dein persönlicher Verwaltungslink</strong> (für Änderungen, Widerruf von Einwilligungen, Stornierung oder Datenlöschung – bitte nicht weitergeben):<br><a href="${escapeHtml(manageLink)}" style="color:#334226;word-break:break-all;">${escapeHtml(manageLink)}</a></p>` : ''}
       <p style="font-size:13px;color:#50594a;">Falls du diese Anmeldung nicht selbst vorgenommen hast, kannst du diese Nachricht ignorieren. Unverifizierte Einträge werden nach Ablauf der Frist automatisch gelöscht.</p>`
    );

    return { subject, text, html };
  }

  if (templateType === 'confirmation') {
    const isWaitlist = row.participant_status === 'warteliste';
    const subject = isWaitlist
      ? `[${row.registration_number}] Wartelisten-Bestätigung – COEXISTENCE WALK 2027`
      : `[${row.registration_number}] Anmeldebestätigung – COEXISTENCE WALK 2027`;

    const intro = isWaitlist
      ? `deine E-Mail-Adresse wurde erfolgreich verifiziert. Aufgrund der aktuellen Kapazitätsgrenze (${row.waitlist_reason || 'Auslastung erreicht'}) steht deine Anmeldung aktuell auf der automatischen Warteliste. Sobald ein Platz frei wird, informieren wir dich umgehend per E-Mail.`
      : 'deine E-Mail-Adresse ist verifiziert und deine Anmeldung für den COEXISTENCE WALK 2027 (11.–18. Juni 2027 in Schleiden-Gemünd) ist hiermit bestätigt.';

    const text = [
      greeting,
      '',
      intro,
      '',
      `Anmeldenummer: ${row.registration_number}`,
      `Teilnehmerstatus: ${statusLabel}`,
      '',
      prog.text,
      '',
      ...(manageLink
        ? [
            'Über deinen persönlichen Link kannst du deine Angaben jederzeit ändern oder stornieren:',
            manageLink,
            ''
          ]
        : [
            `Hinweis: Verwende für spätere Änderungen oder eine Stornierung bitte den persönlichen Verwaltungslink aus deiner ersten E-Mail oder fordere unter ${baseUrl}/anmeldung-2027 einen neuen Link an.`,
            ''
          ]),
      'Bitte beachte, dass Anreise und eine etwaige Übernachtungsbuchung eigenständig erfolgen.',
      '',
      'Herzliche Grüße',
      'Dein Team vom COEXISTENCE WALK 2027'
    ].join('\n');

    const html = wrapHtmlEmail(
      isWaitlist ? 'Aufnahme auf die Warteliste bestätigt' : 'Deine Anmeldebestätigung',
      `<p>${escapeHtml(greeting)}</p>
       <p>${escapeHtml(intro)}</p>
       <p style="padding:12px 16px;background:#f4efe4;border-left:3px solid #334226;">
         <strong>Anmeldenummer:</strong> ${escapeHtml(row.registration_number)}<br>
         <strong>Teilnehmerstatus:</strong> ${escapeHtml(statusLabel)}
       </p>
       ${prog.html}
       ${
         manageLink
           ? `<p style="margin-top:20px;"><strong>Änderung oder Stornierung:</strong><br><a href="${escapeHtml(manageLink)}" style="color:#334226;word-break:break-all;">${escapeHtml(manageLink)}</a></p>`
           : `<p style="font-size:14px;color:#50594a;">Für spätere Änderungen oder eine Stornierung nutze bitte deinen persönlichen Verwaltungslink oder fordere ihn unter <a href="${escapeHtml(baseUrl + '/anmeldung-2027')}" style="color:#334226;">${escapeHtml(baseUrl + '/anmeldung-2027')}</a> erneut an.</p>`
       }
       <p style="font-size:13px;color:#50594a;">Hinweis: Anreise und eine etwaige Übernachtung werden eigenständig durch die Teilnehmenden organisiert.</p>`
    );

    return { subject, text, html };
  }

  if (templateType === 'updated') {
    const subject = `[${row.registration_number}] Deine Anmeldung wurde aktualisiert – COEXISTENCE WALK 2027`;
    const text = [
      greeting,
      '',
      `deine Änderungen zur Anmeldung ${row.registration_number} wurden gespeichert.`,
      `Aktueller Teilnehmerstatus: ${statusLabel}`,
      '',
      prog.text,
      '',
      'Herzliche Grüße',
      'Dein Team vom COEXISTENCE WALK 2027'
    ].join('\n');
    const html = wrapHtmlEmail(
      'Änderung deiner Anmeldung gespeichert',
      `<p>${escapeHtml(greeting)}</p>
       <p>deine Änderungen zur Anmeldung <strong>${escapeHtml(row.registration_number)}</strong> wurden gespeichert.</p>
       <p style="padding:12px 16px;background:#f4efe4;border-left:3px solid #d4a34b;">
         <strong>Teilnehmerstatus:</strong> ${escapeHtml(statusLabel)}
       </p>
       ${prog.html}`
    );
    return { subject, text, html };
  }

  if (templateType === 'cancelled') {
    const subject = `[${row.registration_number}] Stornierungsbestätigung – COEXISTENCE WALK 2027`;
    const text = [
      greeting,
      '',
      `deine Anmeldung mit der Nummer ${row.registration_number} für den COEXISTENCE WALK 2027 wurde wie gewünscht storniert.`,
      'Vielen Dank, dass du uns Bescheid gegeben hast – so können Interessierte von der Warteliste nachrücken.',
      '',
      'Herzliche Grüße',
      'Dein Team vom COEXISTENCE WALK 2027'
    ].join('\n');
    const html = wrapHtmlEmail(
      'Anmeldung storniert',
      `<p>${escapeHtml(greeting)}</p>
       <p>deine Anmeldung mit der Nummer <strong>${escapeHtml(row.registration_number)}</strong> für den COEXISTENCE WALK 2027 wurde storniert.</p>
       <p>Vielen Dank für deine Rückmeldung – dadurch kann ein Platz für die Warteliste freigegeben werden.</p>`
    );
    return { subject, text, html };
  }

  if (templateType === 'waitlist_promoted') {
    const subject = `[${row.registration_number}] Platz frei: Deine Teilnahme ist bestätigt! – COEXISTENCE WALK 2027`;
    const text = [
      greeting,
      '',
      `gute Nachrichten: Es ist ein Platz frei geworden! Deine Anmeldung (${row.registration_number}) ist automatisch von der Warteliste nachgerückt und nun verbindlich bestätigt.`,
      '',
      prog.text,
      '',
      `Falls du doch nicht teilnehmen kannst, storniere bitte zeitnah über deinen persönlichen Verwaltungslink (oder fordere ihn unter ${baseUrl}/anmeldung-2027 erneut an).`,
      '',
      'Herzliche Grüße',
      'Dein Team vom COEXISTENCE WALK 2027'
    ].join('\n');
    const html = wrapHtmlEmail(
      'Von der Warteliste nachgerückt – Teilnahme bestätigt',
      `<p>${escapeHtml(greeting)}</p>
       <p>gute Nachrichten: Es ist ein Platz frei geworden! Deine Anmeldung <strong>${escapeHtml(row.registration_number)}</strong> ist von der Warteliste nachgerückt und nun <strong>bestätigt</strong>.</p>
       ${prog.html}
       <p style="font-size:14px;color:#50594a;">Solltest du nicht teilnehmen können, storniere bitte frühzeitig über deinen Verwaltungslink (erneut anforderbar unter <a href="${escapeHtml(baseUrl + '/anmeldung-2027')}" style="color:#334226;">${escapeHtml(baseUrl + '/anmeldung-2027')}</a>).</p>`
    );
    return { subject, text, html };
  }

  if (templateType === 'reminder') {
    const subject = `[${row.registration_number}] Erinnerung & Hinweise – COEXISTENCE WALK 2027 (11.–18. Juni 2027)`;
    const text = [
      greeting,
      '',
      `bald beginnt der COEXISTENCE WALK 2027 – Wolfstage in der Eifel (11.–18. Juni 2027 in Schleiden-Gemünd)!`,
      `Hiermit erinnern wir dich an deine Anmeldung (${row.registration_number}, Status: ${statusLabel}).`,
      '',
      prog.text,
      '',
      `Aktuelle Programminformationen findest du unter ${baseUrl}/programm-2027.html.`,
      `Falls sich deine Pläne geändert haben, aktualisiere oder storniere deine Teilnahme bitte über deinen Verwaltungslink (erneut anforderbar unter ${baseUrl}/anmeldung-2027).`,
      '',
      'Wir freuen uns auf die Begegnung in der Eifel!',
      'Dein Team vom COEXISTENCE WALK 2027'
    ].join('\n');
    const html = wrapHtmlEmail(
      'Erinnerung zum COEXISTENCE WALK 2027',
      `<p>${escapeHtml(greeting)}</p>
       <p>bald beginnt der <strong>COEXISTENCE WALK 2027 – Wolfstage in der Eifel</strong> (11.–18. Juni 2027 in Schleiden-Gemünd)!</p>
       <p style="padding:12px 16px;background:#f4efe4;border-left:3px solid #334226;">
         <strong>Anmeldenummer:</strong> ${escapeHtml(row.registration_number)}<br>
         <strong>Status:</strong> ${escapeHtml(statusLabel)}
       </p>
       ${prog.html}
       <p>Sollten sich deine Pläne geändert haben, kannst du deine Angaben jederzeit über deinen persönlichen Verwaltungslink anpassen oder stornieren (erneut anforderbar unter <a href="${escapeHtml(baseUrl + '/anmeldung-2027')}" style="color:#334226;">${escapeHtml(baseUrl + '/anmeldung-2027')}</a>).</p>`
    );
    return { subject, text, html };
  }

  // templateType === 'manage_link'
  const subject = `[${row.registration_number}] Dein persönlicher Verwaltungslink – COEXISTENCE WALK 2027`;
  const text = [
    greeting,
    '',
    `du hast einen neuen Zugangslink für deine Anmeldung (${row.registration_number}) zum COEXISTENCE WALK 2027 angefordert.`,
    ...(verifyLink ? ['Bitte bestätige zuerst deine E-Mail-Adresse:', verifyLink, ''] : []),
    'Über folgenden Link kannst du deine Anmeldung einsehen, ändern, stornieren oder löschen:',
    manageLink,
    '',
    'Bitte gib diesen Link nicht an Dritte weiter. Ein zuvor versendeter Verwaltungslink wurde aus Sicherheitsgründen durch diesen neuen Link ersetzt.',
    '',
    'Herzliche Grüße',
    'Dein Team vom COEXISTENCE WALK 2027'
  ].join('\n');
  const html = wrapHtmlEmail(
    'Dein persönlicher Verwaltungslink',
    `<p>${escapeHtml(greeting)}</p>
     <p>du hast einen neuen Zugangslink für deine Anmeldung <strong>${escapeHtml(row.registration_number)}</strong> angefordert.</p>
     ${verifyLink ? `<p><a href="${escapeHtml(verifyLink)}" style="display:inline-block;padding:11px 18px;background:#d4a34b;color:#171d14;text-decoration:none;font-weight:700;border-radius:4px;">E-Mail-Adresse bestätigen</a></p>` : ''}
     <p style="margin:20px 0;"><a href="${escapeHtml(manageLink)}" style="display:inline-block;padding:12px 20px;background:#334226;color:#ffffff;text-decoration:none;font-weight:700;border-radius:4px;">Anmeldung verwalten / stornieren</a></p>
     <p style="font-size:13px;color:#50594a;word-break:break-all;">Direktlink: <a href="${escapeHtml(manageLink)}" style="color:#334226;">${escapeHtml(manageLink)}</a></p>
     <p style="font-size:13px;color:#50594a;">Aus Sicherheitsgründen wurde dein vorheriger Verwaltungslink durch diesen neuen Link ersetzt.</p>`
  );
  return { subject, text, html };
}

async function dispatchRawEmail(env, { to, toName, subject, text, html }) {
  const provider = String(env?.EMAIL_PROVIDER || '').trim().toLowerCase();
  const fromEmail = (env?.EMAIL_FROM || 'anmeldung@coexistence-walk.de').trim();
  const fromName = (env?.EMAIL_FROM_NAME || 'COEXISTENCE WALK 2027').trim();
  const replyTo = (env?.EMAIL_REPLY_TO || 'info@coexistence-walk.de').trim();

  if (!provider) {
    return {
      ok: false,
      status: 'unconfigured',
      error: 'EMAIL_PROVIDER ist nicht konfiguriert.'
    };
  }

  try {
    if (provider === 'resend') {
      const apiKey = (env?.RESEND_API_KEY || '').trim();
      if (!apiKey) return { ok: false, status: 'unconfigured', error: 'RESEND_API_KEY fehlt.' };
      const apiUrl = env?.RESEND_API_URL || 'https://api.resend.com/emails';
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: `${fromName} <${fromEmail}>`,
          to: [to],
          reply_to: replyTo,
          subject,
          text,
          html
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) {
        const errBody = await res.text();
        return { ok: false, status: 'failed', error: `Resend HTTP ${res.status}: ${errBody.slice(0, 200)}` };
      }
      return { ok: true, status: 'sent', error: '' };
    }

    if (provider === 'brevo') {
      const apiKey = (env?.BREVO_API_KEY || '').trim();
      if (!apiKey) return { ok: false, status: 'unconfigured', error: 'BREVO_API_KEY fehlt.' };
      const apiUrl = env?.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email';
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        },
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
      if (!res.ok) {
        const errBody = await res.text();
        return { ok: false, status: 'failed', error: `Brevo HTTP ${res.status}: ${errBody.slice(0, 200)}` };
      }
      return { ok: true, status: 'sent', error: '' };
    }

    if (provider === 'webhook') {
      const webhookUrl = (env?.EMAIL_WEBHOOK_URL || '').trim();
      if (!webhookUrl) return { ok: false, status: 'unconfigured', error: 'EMAIL_WEBHOOK_URL fehlt.' };
      const headers = { 'Content-Type': 'application/json' };
      if (env?.EMAIL_WEBHOOK_SECRET) {
        headers['Authorization'] = `Bearer ${env.EMAIL_WEBHOOK_SECRET}`;
      }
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
      if (!res.ok) {
        const errBody = await res.text();
        return { ok: false, status: 'failed', error: `Mail-Webhook HTTP ${res.status}: ${errBody.slice(0, 200)}` };
      }
      return { ok: true, status: 'sent', error: '' };
    }

    return {
      ok: false,
      status: 'unconfigured',
      error: `Unbekannter EMAIL_PROVIDER: ${provider}`
    };
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      error: String(err?.message || err).slice(0, 200)
    };
  }
}

export async function sendParticipantMail(request, env, row, templateType, tokens = {}) {
  const { subject, text, html } = buildMailContent(request, env, row, templateType, tokens);
  const toName = `${row.first_name} ${row.last_name}`.trim();
  const result = await dispatchRawEmail(env, {
    to: row.email,
    toName,
    subject,
    text,
    html
  });

  const nowIso = new Date().toISOString();
  if (env?.DB && row?.id) {
    if (templateType === 'verification') {
      await env.DB.prepare(
        `UPDATE registrations
         SET verification_mail_status = ?,
             verification_mail_sent_at = CASE WHEN ? = 'sent' THEN ? ELSE verification_mail_sent_at END,
             last_mail_error = ?
         WHERE id = ?`
      ).bind(result.status, result.status, nowIso, result.error, row.id).run();
    } else if (
      templateType === 'confirmation' ||
      templateType === 'waitlist_promoted' ||
      templateType === 'updated' ||
      templateType === 'cancelled'
    ) {
      await env.DB.prepare(
        `UPDATE registrations
         SET confirmation_mail_status = ?,
             confirmation_mail_sent_at = CASE WHEN ? = 'sent' THEN ? ELSE confirmation_mail_sent_at END,
             last_mail_error = ?
         WHERE id = ?`
      ).bind(result.status, result.status, nowIso, result.error, row.id).run();
    } else if (templateType === 'reminder') {
      await env.DB.prepare(
        `UPDATE registrations
         SET reminder_mail_status = ?,
             reminder_mail_sent_at = CASE WHEN ? = 'sent' THEN ? ELSE reminder_mail_sent_at END,
             last_mail_error = ?
         WHERE id = ?`
      ).bind(result.status, result.status, nowIso, result.error, row.id).run();
    }
  }

  return result;
}

