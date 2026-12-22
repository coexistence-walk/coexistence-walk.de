'use strict';

(() => {
  const app = document.getElementById('cw2027-admin-app');
  if (!app) return;

  const state = {
    csrfToken: '',
    authenticated: false,
    items: [],
    availability: null,
    program: null,
    activeItem: null
  };

  const loginSection = document.getElementById('admin-login-section');
  const dashboardSection = document.getElementById('admin-dashboard-section');
  const banner = document.getElementById('admin-banner');
  const loginForm = document.getElementById('admin-login-form');
  const loginError = document.getElementById('admin-login-error');
  const kpiContainer = document.getElementById('admin-kpi-grid');
  const tableBody = document.getElementById('admin-table-body');
  const resultCount = document.getElementById('admin-result-count');

  const detailDialog = document.getElementById('admin-detail-dialog');
  const capacityDialog = document.getElementById('admin-capacity-dialog');

  const STATUS_LABELS = {
    eingegangen: 'Eingegangen',
    bestaetigt: 'Bestätigt',
    warteliste: 'Warteliste',
    storniert: 'Storniert'
  };

  const VERIFY_LABELS = {
    pending: 'Ausstehend',
    verified: 'Verifiziert'
  };

  const CHECKIN_LABELS = {
    ausstehend: 'Ausstehend',
    eingecheckt: 'Eingecheckt',
    nicht_erschienen: 'Nicht erschienen'
  };

  const MAIL_LABELS = {
    not_sent: 'Nicht gesendet',
    sent: 'Gesendet',
    failed: 'Fehler',
    unconfigured: 'Nicht konfig.'
  };

  const TRAVEL_LABELS = {
    '': '–',
    pkw: 'PKW',
    bahn: 'Bahn',
    fahrrad: 'Fahrrad',
    zu_fuss: 'Zu Fuß',
    sonstiges: 'Sonstiges'
  };

  function showAdminBanner(type, title, text) {
    if (!banner) return;
    banner.hidden = false;
    banner.className = 'reg-banner' + (type ? ` is-${type}` : '');
    banner.textContent = '';
    const box = document.createElement('div');
    const st = document.createElement('strong');
    st.textContent = title;
    const p = document.createElement('p');
    p.textContent = text;
    box.append(st, p);
    banner.append(box);
  }

  function fmtDateTime(iso) {
    if (!iso) return '–';
    try {
      return new Date(iso).toLocaleString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return iso;
    }
  }

  function makePill(clsSuffix, label) {
    const span = document.createElement('span');
    span.className = `status-pill st-${clsSuffix}`;
    span.textContent = label;
    return span;
  }

  async function api(url, method = 'GET', bodyObj = null) {
    const headers = {
      'Accept': 'application/json',
      'X-Requested-With': 'CW2027'
    };
    if (state.csrfToken && method !== 'GET') {
      headers['X-CSRF-Token'] = state.csrfToken;
    }
    const opts = { method, headers, credentials: 'same-origin' };
    if (bodyObj !== null) {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(bodyObj);
    }
    const res = await fetch(url, opts);
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = { ok: false, message: `Serverantwort HTTP ${res.status}` };
    }
    if (res.status === 401 && state.authenticated) {
      state.authenticated = false;
      toggleAuthUI(false);
    }
    return { status: res.status, ok: res.ok && data?.ok !== false, data };
  }

  function toggleAuthUI(authenticated) {
    state.authenticated = authenticated;
    loginSection.hidden = authenticated;
    dashboardSection.hidden = !authenticated;
  }

  function getFilterParams() {
    const params = new URLSearchParams();
    const fields = [
      ['q', 'flt-q'],
      ['status', 'flt-status'],
      ['verification', 'flt-verification'],
      ['checkin', 'flt-checkin'],
      ['day', 'flt-day'],
      ['dog', 'flt-dog'],
      ['consentMedia', 'flt-media'],
      ['consentNewsletter', 'flt-newsletter']
    ];
    for (const [param, id] of fields) {
      const val = document.getElementById(id)?.value?.trim() || '';
      if (val) params.set(param, val);
    }
    return params;
  }

  function renderKPIs(stats, availability) {
    if (!kpiContainer || !stats) return;
    kpiContainer.textContent = '';
    const capTotal = availability?.totalMax ?? '–';
    const capDogs = availability?.dogsMax ?? '–';
    const cards = [
      [String(stats.total), 'Anmeldungen gesamt'],
      [`${stats.confirmed} / ${capTotal}`, 'Bestätigt / Kapazität'],
      [String(stats.received), 'Eingegangen (offen)'],
      [String(stats.waitlisted), 'Warteliste'],
      [String(stats.cancelled), 'Storniert'],
      [String(stats.verified), 'E-Mail verifiziert'],
      [String(stats.checkedIn), 'Eingecheckt vor Ort'],
      [`${stats.activeDogs} / ${capDogs}`, 'Mitgebrachte Hunde'],
      [`${stats.mediaConsents} / ${stats.newsletterConsents}`, 'Foto- / Newsletter-Einw.']
    ];
    for (const [val, label] of cards) {
      const div = document.createElement('div');
      div.className = 'admin-kpi';
      const st = document.createElement('strong');
      st.textContent = val;
      const sp = document.createElement('span');
      sp.textContent = label;
      div.append(st, sp);
      kpiContainer.append(div);
    }
  }

  function renderTable(items) {
    tableBody.textContent = '';
    if (resultCount) {
      resultCount.textContent = `${items.length} ${items.length === 1 ? 'Datensatz' : 'Datensätze'} angezeigt`;
    }

    if (items.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.textContent = 'Keine Anmeldungen für die gewählten Filterkriterien gefunden.';
      tr.append(td);
      tableBody.append(tr);
      return;
    }

    for (const item of items) {
      const tr = document.createElement('tr');

      const tdNum = document.createElement('td');
      const strongNum = document.createElement('strong');
      strongNum.textContent = item.registrationNumber;
      const dateSmall = document.createElement('div');
      dateSmall.className = 'mini';
      dateSmall.textContent = fmtDateTime(item.createdAt);
      tdNum.append(strongNum, dateSmall);

      const tdPerson = document.createElement('td');
      const fullName = [item.salutation, item.academicTitle, item.firstName, item.lastName].filter(Boolean).join(' ');
      const nameDiv = document.createElement('strong');
      nameDiv.textContent = fullName;
      const mailDiv = document.createElement('div');
      mailDiv.className = 'mini';
      mailDiv.textContent = item.email + (item.phone ? ` · ${item.phone}` : '');
      tdPerson.append(nameDiv, mailDiv);

      const tdStatus = document.createElement('td');
      tdStatus.append(makePill(item.participantStatus, STATUS_LABELS[item.participantStatus] || item.participantStatus));

      const tdVerify = document.createElement('td');
      tdVerify.append(makePill(item.emailVerificationStatus, VERIFY_LABELS[item.emailVerificationStatus] || item.emailVerificationStatus));

      const tdProg = document.createElement('td');
      tdProg.textContent =
        (item.participationScope === 'full' ? 'Gesamt (8 Tage)' : `${item.selectedDays.length} Tag(e)`) +
        ` · ${item.selectedItems.length} Pkt.` +
        (item.bringsDog === 'yes' ? ` · 🐕 ${item.dogCount}` : '');

      const tdMails = document.createElement('td');
      const m1 = document.createElement('div');
      m1.className = 'mini';
      m1.textContent = `Best.: ${MAIL_LABELS[item.confirmationMailStatus] || item.confirmationMailStatus}`;
      const m2 = document.createElement('div');
      m2.className = 'mini';
      m2.textContent = `Erinn.: ${MAIL_LABELS[item.reminderMailStatus] || item.reminderMailStatus}`;
      tdMails.append(m1, m2);

      const tdCheckin = document.createElement('td');
      tdCheckin.append(makePill(item.checkinStatus, CHECKIN_LABELS[item.checkinStatus] || item.checkinStatus));

      const tdActions = document.createElement('td');
      const actWrap = document.createElement('div');
      actWrap.style.display = 'flex';
      actWrap.style.gap = '.4rem';
      actWrap.style.flexWrap = 'wrap';

      if (item.participantStatus !== 'storniert') {
        const quickBtn = document.createElement('button');
        quickBtn.type = 'button';
        quickBtn.className = 'btn outline btn-sm';
        const isChecked = item.checkinStatus === 'eingecheckt';
        quickBtn.textContent = isChecked ? 'Check-in aufheben' : 'Check-in';
        quickBtn.addEventListener('click', () => quickToggleCheckin(item));
        actWrap.append(quickBtn);
      }

      const detailBtn = document.createElement('button');
      detailBtn.type = 'button';
      detailBtn.className = 'btn btn-sm';
      detailBtn.textContent = 'Verwalten';
      detailBtn.addEventListener('click', () => openDetailModal(item.id));
      actWrap.append(detailBtn);

      tdActions.append(actWrap);
      tr.append(tdNum, tdPerson, tdStatus, tdVerify, tdProg, tdMails, tdCheckin, tdActions);
      tableBody.append(tr);
    }
  }

  async function loadRegistrations() {
    const qs = getFilterParams().toString();
    const res = await api('/api/admin/registrations' + (qs ? `?${qs}` : ''), 'GET');
    if (!res.ok) {
      showAdminBanner('error', 'Laden fehlgeschlagen', res.data?.message || 'Daten konnten nicht geladen werden.');
      return;
    }
    state.items = res.data.items || [];
    state.availability = res.data.availability || null;
    state.program = res.data.program || null;
    renderKPIs(res.data.stats, res.data.availability);
    renderTable(state.items);
  }

  async function quickToggleCheckin(item) {
    const next = item.checkinStatus === 'eingecheckt' ? 'ausstehend' : 'eingecheckt';
    const res = await api('/api/admin/registration', 'PATCH', {
      id: item.id,
      checkinStatus: next
    });
    if (!res.ok) {
      showAdminBanner('error', 'Check-in fehlgeschlagen', res.data?.message || 'Fehler beim Speichern.');
      return;
    }
    await loadRegistrations();
  }

  async function openDetailModal(id) {
    const res = await api(`/api/admin/registration?id=${encodeURIComponent(id)}`, 'GET');
    if (!res.ok) {
      showAdminBanner('error', 'Details nicht abrufbar', res.data?.message || 'Fehler.');
      return;
    }
    const r = res.data.registration;
    const logs = res.data.auditLogs || [];
    state.activeItem = r;

    document.getElementById('dlg-title').textContent = `${r.registrationNumber} – ${r.firstName} ${r.lastName}`;
    const dl = document.getElementById('dlg-detail-list');
    dl.textContent = '';

    const entries = [
      ['Anmeldenummer & Status', `${r.registrationNumber} (${r.registrationStatus})`],
      ['Anmeldedatum / Aktualisiert', `${fmtDateTime(r.createdAt)} / ${fmtDateTime(r.updatedAt)}`],
      ['Name', [r.salutation, r.academicTitle, r.firstName, r.lastName].filter(Boolean).join(' ')],
      ['Kontakt', `${r.email}${r.phone ? ' · Tel.: ' + r.phone : ''}`],
      ['E-Mail-Verifizierung', `${VERIFY_LABELS[r.emailVerificationStatus]} (${fmtDateTime(r.emailVerifiedAt)})`],
      ['Anreise & Fahrgemeinschaft', `${TRAVEL_LABELS[r.travelMode] || '–'} · ${r.arrivalDate || '–'} bis ${r.departureDate || '–'} · Fahrgemeinschaft: ${r.carpoolInterest ? 'Ja' : 'Nein'}`],
      ['Hund wird mitgebracht', r.bringsDog === 'yes' ? `Ja (Anzahl: ${r.dogCount})` : 'Nein'],
      ['Versandstatus E-Mails', `Verifizierung: ${MAIL_LABELS[r.verificationMailStatus]} (${fmtDateTime(r.verificationMailSentAt)}) | Bestätigung: ${MAIL_LABELS[r.confirmationMailStatus]} (${fmtDateTime(r.confirmationMailSentAt)}) | Erinnerung: ${MAIL_LABELS[r.reminderMailStatus]} (${fmtDateTime(r.reminderMailSentAt)})`],
      ['Rechtstext-Versionen', `Teilnahmebedingungen v${r.termsVersion} (${fmtDateTime(r.termsAcceptedAt)}) · Datenschutz v${r.privacyVersion} · Hinweise v${r.orgNotesVersion}`],
      ['Foto- & Videoeinwilligung', r.consentMedia ? `Erteilt am ${fmtDateTime(r.consentMediaAt)}` : `Nicht erteilt${r.consentMediaUpdatedAt ? ' (widerrufen am ' + fmtDateTime(r.consentMediaUpdatedAt) + ')' : ''}`],
      ['Newsletter-Einwilligung', r.consentNewsletter ? `Erteilt am ${fmtDateTime(r.consentNewsletterAt)}` : `Nicht erteilt${r.consentNewsletterUpdatedAt ? ' (widerrufen am ' + fmtDateTime(r.consentNewsletterUpdatedAt) + ')' : ''}`],
      ['n8n-Webhook', `${r.webhookStatus}${r.webhookSentAt ? ' (' + fmtDateTime(r.webhookSentAt) + ')' : ''}`]
    ];

    if (r.waitlistReason) {
      entries.push(['Wartelisten-Grund', r.waitlistReason]);
    }
    if (r.lastMailError) {
      entries.push(['Letzter Mail-Fehler', r.lastMailError]);
    }

    for (const [k, v] of entries) {
      const wrap = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      wrap.append(dt, dd);
      dl.append(wrap);
    }

    const progBox = document.getElementById('dlg-program-list');
    progBox.textContent = '';
    for (const d of r.programSummary || []) {
      const li = document.createElement('li');
      li.textContent = `${d.weekday}, ${d.dateLabel} (${d.dayTitle}): ${d.items.join(', ')}`;
      progBox.append(li);
    }

    document.getElementById('dlg-participant-status').value = r.participantStatus;
    document.getElementById('dlg-checkin-status').value = r.checkinStatus;
    document.getElementById('dlg-internal-notes').value = r.internalNotes || '';
    document.getElementById('dlg-notify-participant').checked = false;
    document.getElementById('dlg-feedback').textContent = '';

    const logList = document.getElementById('dlg-audit-list');
    logList.textContent = '';
    for (const l of logs.slice(0, 10)) {
      const li = document.createElement('li');
      li.textContent = `${fmtDateTime(l.created_at)} [${l.actor}] ${l.action}${l.details ? ' – ' + l.details : ''}`;
      logList.append(li);
    }

    if (typeof detailDialog.showModal === 'function' && !detailDialog.open) {
      detailDialog.showModal();
    }
  }

  // Detail-Formular speichern
  document.getElementById('dlg-edit-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.activeItem) return;
    const fb = document.getElementById('dlg-feedback');
    fb.textContent = 'Wird gespeichert…';

    const res = await api('/api/admin/registration', 'PATCH', {
      id: state.activeItem.id,
      participantStatus: document.getElementById('dlg-participant-status').value,
      checkinStatus: document.getElementById('dlg-checkin-status').value,
      internalNotes: document.getElementById('dlg-internal-notes').value,
      notifyParticipant: document.getElementById('dlg-notify-participant').checked
    });

    fb.textContent = res.data?.message || (res.ok ? 'Gespeichert.' : 'Fehler beim Speichern.');
    if (res.ok) {
      state.activeItem = res.data.registration;
      await loadRegistrations();
    }
  });

  async function triggerSingleMailAction(actionName) {
    if (!state.activeItem) return;
    const fb = document.getElementById('dlg-feedback');
    fb.textContent = 'E-Mail wird versendet…';
    const res = await api('/api/admin/registration', 'POST', {
      action: actionName,
      id: state.activeItem.id
    });
    fb.textContent = res.data?.message || 'Aktion ausgeführt.';
    if (res.data?.registration) {
      state.activeItem = res.data.registration;
      await loadRegistrations();
    }
  }

  document.getElementById('btn-dlg-resend-verify')?.addEventListener('click', () => triggerSingleMailAction('resend_verification'));
  document.getElementById('btn-dlg-send-confirm')?.addEventListener('click', () => triggerSingleMailAction('send_confirmation'));
  document.getElementById('btn-dlg-send-reminder')?.addEventListener('click', () => triggerSingleMailAction('send_reminder'));

  document.getElementById('btn-dlg-delete-gdpr')?.addEventListener('click', async () => {
    if (!state.activeItem) return;
    const ok = window.confirm(
      `Soll der Teilnehmerdatensatz ${state.activeItem.registrationNumber} (${state.activeItem.firstName} ${state.activeItem.lastName}) unwiderruflich gemäß DSGVO gelöscht werden?`
    );
    if (!ok) return;
    const res = await api(`/api/admin/registration?id=${encodeURIComponent(state.activeItem.id)}`, 'DELETE');
    if (!res.ok) {
      document.getElementById('dlg-feedback').textContent = res.data?.message || 'Löschung fehlgeschlagen.';
      return;
    }
    detailDialog.close();
    showAdminBanner('success', 'Datensatz gelöscht', res.data.message);
    await loadRegistrations();
  });

  document.getElementById('btn-dlg-close')?.addEventListener('click', () => detailDialog.close());

  // Kapazitätsverwaltung
  document.getElementById('btn-open-capacity')?.addEventListener('click', () => {
    if (!state.availability || !capacityDialog) return;
    const caps = state.availability.capacities || {};
    document.getElementById('cap-event-total').value = String(caps.event_total ?? 120);
    document.getElementById('cap-dogs-total').value = String(caps.dogs_total ?? 25);
    const dayWrap = document.getElementById('cap-days-fields');
    dayWrap.textContent = '';

    for (const day of state.program?.days || []) {
      const field = document.createElement('div');
      field.className = 'reg-field';
      const lbl = document.createElement('label');
      lbl.className = 'reg-label';
      lbl.htmlFor = `cap-day-${day.date}`;
      lbl.textContent = `${day.weekday}, ${day.dateLabel}`;
      const inp = document.createElement('input');
      inp.className = 'reg-input';
      inp.type = 'number';
      inp.min = '0';
      inp.max = '10000';
      inp.id = `cap-day-${day.date}`;
      inp.dataset.capKey = `day:${day.date}`;
      inp.value = String(caps[`day:${day.date}`] ?? caps.event_total ?? 120);
      field.append(lbl, inp);
      dayWrap.append(field);
    }
    document.getElementById('cap-feedback').textContent = '';
    capacityDialog.showModal();
  });

  document.getElementById('btn-cap-close')?.addEventListener('click', () => capacityDialog.close());

  document.getElementById('cap-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const capacities = {
      event_total: Number(document.getElementById('cap-event-total').value),
      dogs_total: Number(document.getElementById('cap-dogs-total').value)
    };
    document.querySelectorAll('[data-cap-key]').forEach((inp) => {
      capacities[inp.dataset.capKey] = Number(inp.value);
    });
    const res = await api('/api/admin/registration', 'POST', {
      action: 'update_capacity',
      capacities
    });
    document.getElementById('cap-feedback').textContent = res.data?.message || '';
    if (res.ok) {
      capacityDialog.close();
      showAdminBanner('success', 'Kapazitäten aktualisiert', res.data.message);
      await loadRegistrations();
    }
  });

  // Toolbar-Aktionen
  let searchTimer = null;
  document.getElementById('flt-q')?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadRegistrations, 250);
  });

  ['flt-status', 'flt-verification', 'flt-checkin', 'flt-day', 'flt-dog', 'flt-media', 'flt-newsletter'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', loadRegistrations);
  });

  document.getElementById('btn-reset-filters')?.addEventListener('click', () => {
    ['flt-q', 'flt-status', 'flt-verification', 'flt-checkin', 'flt-day', 'flt-dog', 'flt-media', 'flt-newsletter'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    loadRegistrations();
  });

  document.getElementById('btn-refresh')?.addEventListener('click', loadRegistrations);

  document.getElementById('btn-export-csv')?.addEventListener('click', () => {
    const qs = getFilterParams().toString();
    window.location.href = '/api/admin/export' + (qs ? `?${qs}` : '');
  });

  document.getElementById('btn-bulk-reminders')?.addEventListener('click', async () => {
    const ok = window.confirm(
      'Erinnerungsmails jetzt an alle bestätigten, verifizierten Teilnehmenden versenden, die bisher noch keine Erinnerungsmail erhalten haben?'
    );
    if (!ok) return;
    const res = await api('/api/admin/registration', 'POST', { action: 'send_bulk_reminders' });
    showAdminBanner(res.ok ? 'success' : 'error', 'Erinnerungsmails', res.data?.message || 'Abgeschlossen.');
    await loadRegistrations();
  });

  document.getElementById('btn-cleanup-expired')?.addEventListener('click', async () => {
    const res = await api('/api/admin/registration', 'POST', { action: 'cleanup_expired' });
    showAdminBanner('success', 'Bereinigung', res.data?.message || 'Abgeschlossen.');
    await loadRegistrations();
  });

  // Login & Logout
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.textContent = '';
    const pwdInput = document.getElementById('admin-password');
    const password = pwdInput.value;
    if (!password) {
      loginError.textContent = 'Bitte Passwort eingeben.';
      return;
    }

    const res = await api('/api/admin/session', 'POST', { password });
    if (!res.ok) {
      loginError.textContent = res.data?.message || 'Anmeldung fehlgeschlagen.';
      return;
    }
    pwdInput.value = '';
    if (res.data.csrfToken) state.csrfToken = res.data.csrfToken;
    toggleAuthUI(true);
    if (banner) banner.hidden = true;
    await loadRegistrations();
  });

  document.getElementById('btn-admin-logout')?.addEventListener('click', async () => {
    await api('/api/admin/session', 'DELETE');
    toggleAuthUI(false);
    showAdminBanner('success', 'Abgemeldet', 'Die Administrationssitzung wurde beendet.');
  });

  // Separater Newsletter-Verteiler im Admin-Bereich
  const nlTbody = document.getElementById('admin-nl-table-body');
  const nlSummary = document.getElementById('admin-nl-summary');

  async function loadNewsletterSubscribers() {
    if (!nlTbody) return;
    const params = new URLSearchParams();
    const q = document.getElementById('flt-nl-q')?.value?.trim() || '';
    const st = document.getElementById('flt-nl-status')?.value?.trim() || '';
    if (q) params.set('q', q);
    if (st) params.set('status', st);
    const qs = params.toString();
    const res = await api('/api/admin/newsletter' + (qs ? `?${qs}` : ''), 'GET');
    if (!res.ok) return;

    const stats = res.data.stats || { total: 0, subscribed: 0, pending: 0 };
    if (nlSummary) {
      nlSummary.textContent = res.data.tableReady === false
        ? 'Hinweis: Bitte Migration migrations/0002_newsletter.sql auf D1 ausführen.'
        : `Gesamt: ${stats.total} · Bestätigt (Double-Opt-In): ${stats.subscribed} · Offen: ${stats.pending}`;
    }

    nlTbody.textContent = '';
    const items = res.data.items || [];
    if (items.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.textContent = 'Keine Newsletter-Einträge vorhanden.';
      tr.append(td);
      nlTbody.append(tr);
      return;
    }

    const NL_STATUS = { subscribed: 'Bestätigt', pending: 'Ausstehend', unsubscribed: 'Abgemeldet' };
    for (const sub of items) {
      const tr = document.createElement('tr');
      const tdEmail = document.createElement('td');
      tdEmail.textContent = sub.email;
      const tdName = document.createElement('td');
      tdName.textContent = sub.firstName || '–';
      const tdSt = document.createElement('td');
      tdSt.append(makePill(sub.status === 'subscribed' ? 'verified' : 'pending', NL_STATUS[sub.status] || sub.status));
      const tdCreated = document.createElement('td');
      tdCreated.textContent = fmtDateTime(sub.createdAt);
      const tdVerified = document.createElement('td');
      tdVerified.textContent = fmtDateTime(sub.verifiedAt);
      const tdAct = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn danger-outline btn-sm';
      delBtn.textContent = 'DSGVO löschen';
      delBtn.addEventListener('click', async () => {
        if (!window.confirm(`Newsletter-Eintrag ${sub.email} gemäß DSGVO löschen?`)) return;
        const dr = await api(`/api/admin/newsletter?id=${encodeURIComponent(sub.id)}`, 'DELETE');
        if (dr.ok) loadNewsletterSubscribers();
      });
      tdAct.append(delBtn);
      tr.append(tdEmail, tdName, tdSt, tdCreated, tdVerified, tdAct);
      nlTbody.append(tr);
    }
  }

  document.getElementById('flt-nl-q')?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadNewsletterSubscribers, 250);
  });
  document.getElementById('flt-nl-status')?.addEventListener('change', loadNewsletterSubscribers);
  document.getElementById('btn-nl-refresh')?.addEventListener('click', loadNewsletterSubscribers);
  document.getElementById('btn-nl-export')?.addEventListener('click', () => {
    const params = new URLSearchParams({ export: 'csv' });
    const q = document.getElementById('flt-nl-q')?.value?.trim() || '';
    const st = document.getElementById('flt-nl-status')?.value?.trim() || '';
    if (q) params.set('q', q);
    if (st) params.set('status', st);
    window.location.href = `/api/admin/newsletter?${params.toString()}`;
  });

  // Tab-Umschaltung zwischen Anmeldung 2027 und Newsletter
  const tabRegBtn = document.getElementById('tab-btn-registrations');
  const tabNlBtn = document.getElementById('tab-btn-newsletter');
  const paneReg = document.getElementById('admin-pane-registrations');
  const paneNl = document.getElementById('admin-pane-newsletter');

  function selectAdminTab(which) {
    if (!paneReg || !paneNl || !tabRegBtn || !tabNlBtn) return;
    const isNl = which === 'newsletter';
    paneReg.hidden = isNl;
    paneNl.hidden = !isNl;
    tabRegBtn.setAttribute('aria-pressed', String(!isNl));
    tabNlBtn.setAttribute('aria-pressed', String(isNl));
    if (isNl) loadNewsletterSubscribers();
  }

  tabRegBtn?.addEventListener('click', () => selectAdminTab('registrations'));
  tabNlBtn?.addEventListener('click', () => selectAdminTab('newsletter'));

  async function init() {
    try {
      const res = await api('/api/admin/session', 'GET');
      if (res.ok && res.data) {
        state.csrfToken = res.data.csrfToken || '';
        if (!res.data.dbReady || !res.data.adminConfigured) {
          showAdminBanner(
            'waitlist',
            'Konfigurationshinweis',
            'Für den produktiven Zugriff müssen die Cloudflare-D1-Datenbank (Binding DB) sowie ADMIN_PASSWORD_HASH und SECURITY_SECRET in den Umgebungsvariablen gesetzt sein.'
          );
        }
        if (res.data.authenticated) {
          toggleAuthUI(true);
          await loadRegistrations();
          return;
        }
      }
    } catch {
      showAdminBanner('error', 'API nicht erreichbar', 'Die Administrations-API ist unter diesem statischen Vorschau-Port nicht aktiv.');
    }
    toggleAuthUI(false);
  }

  init();
})();

