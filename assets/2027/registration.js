'use strict';

(() => {
  const root = document.getElementById('cw2027-registration-app');
  if (!root) return;

  const state = {
    mode: 'create', // 'create' | 'verify' | 'manage'
    csrfToken: '',
    turnstileSiteKey: '',
    turnstileEnabled: false,
    turnstileWidgetId: null,
    turnstileToken: '',
    recoverTurnstileWidgetId: null,
    recoverTurnstileToken: '',
    availability: null,
    manageToken: '',
    currentRegistration: null,
    activeCategoryFilter: 'all',
    submitting: false
  };

  const form = document.getElementById('cw2027-form');
  const liveBanner = document.getElementById('reg-live-banner');
  const errorSummary = document.getElementById('reg-error-summary');
  const errorSummaryList = document.getElementById('reg-error-list');
  const resultView = document.getElementById('reg-result-view');
  const verifyView = document.getElementById('reg-verify-view');
  const manageHeader = document.getElementById('reg-manage-header');
  const dangerZone = document.getElementById('reg-danger-zone');
  const legalFieldset = document.getElementById('reg-legal-mandatory-wrap');
  const turnstileSection = document.getElementById('reg-turnstile-wrap');
  const recoverDetails = document.getElementById('reg-recover-details');
  const submitBtn = document.getElementById('reg-submit-btn');

  const dogRadios = [...document.querySelectorAll('input[name="bringsDog"]')];
  const dogCountGroup = document.getElementById('dog-count-group');
  const dogCountInput = document.getElementById('reg-dog-count');

  const scopeRadios = [...document.querySelectorAll('input[name="participationScope"]')];
  const dayCheckboxes = [...document.querySelectorAll('input[name="selectedDays"]')];
  const itemCheckboxes = [...document.querySelectorAll('input[name="selectedItems"]')];
  const filterPills = [...document.querySelectorAll('[data-format-filter]')];
  const selectionCounter = document.getElementById('reg-selection-counter');

  const STATUS_TEXT = {
    eingegangen: 'Eingegangen (E-Mail-Verifizierung ausstehend)',
    bestaetigt: 'Bestätigt',
    warteliste: 'Warteliste',
    storniert: 'Storniert'
  };

  function setBanner(type, title, text) {
    if (!liveBanner) return;
    liveBanner.hidden = false;
    liveBanner.className = 'reg-banner' + (type ? ` is-${type}` : '');
    liveBanner.textContent = '';
    const wrap = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = title;
    const p = document.createElement('p');
    p.textContent = text;
    wrap.append(strong, p);
    liveBanner.append(wrap);
  }

  function clearFieldErrors() {
    if (errorSummary) {
      errorSummary.hidden = true;
      errorSummaryList.textContent = '';
    }
    document.querySelectorAll('.reg-field-error').forEach((el) => {
      el.textContent = '';
    });
    document.querySelectorAll('[aria-invalid="true"]').forEach((el) => {
      el.removeAttribute('aria-invalid');
    });
  }

  const FIELD_MAP = {
    salutation: { id: 'reg-salutation', label: 'Anrede' },
    academicTitle: { id: 'reg-academic-title', label: 'Akademischer Titel' },
    firstName: { id: 'reg-first-name', label: 'Vorname' },
    lastName: { id: 'reg-last-name', label: 'Nachname' },
    email: { id: 'reg-email', label: 'E-Mail-Adresse' },
    phone: { id: 'reg-phone', label: 'Telefonnummer' },
    participationScope: { id: 'scope-full', errId: 'err-participationScope', label: 'Teilnahmeumfang' },
    selectedDays: { id: 'scope-single', errId: 'err-selectedProgram', label: 'Veranstaltungstage' },
    selectedItems: { id: 'scope-single', errId: 'err-selectedProgram', label: 'Programmpunkte' },
    arrivalDate: { id: 'reg-arrival-date', label: 'Anreisedatum' },
    departureDate: { id: 'reg-departure-date', label: 'Abreisedatum' },
    travelMode: { id: 'reg-travel-mode', label: 'Anreiseart' },
    bringsDog: { id: 'dog-yes', errId: 'err-bringsDog', label: 'Hund wird mitgebracht' },
    dogCount: { id: 'reg-dog-count', label: 'Anzahl der Hunde' },
    acceptedTerms: { id: 'reg-terms', errId: 'err-acceptedTerms', label: 'Teilnahmebedingungen' },
    acknowledgedPrivacy: { id: 'reg-privacy', errId: 'err-acknowledgedPrivacy', label: 'Datenschutzhinweise' },
    acknowledgedOrgNotes: { id: 'reg-org-notes', errId: 'err-acknowledgedOrgNotes', label: 'Organisatorische Teilnahmehinweise' },
    turnstileToken: { id: 'turnstile-container', errId: 'err-turnstileToken', label: 'Spam-Schutz' }
  };

  function showValidationErrors(errorsObj, fallbackMessage) {
    clearFieldErrors();
    const entries = Object.entries(errorsObj || {});
    if (entries.length === 0 && fallbackMessage) {
      setBanner('error', 'Hinweis zur Übermittlung', fallbackMessage);
      liveBanner?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    for (const [key, msg] of entries) {
      const meta = FIELD_MAP[key];
      const inputEl = meta ? document.getElementById(meta.id) : null;
      const errEl = document.getElementById(meta?.errId || `err-${key}`);
      if (inputEl && inputEl.tagName !== 'DIV') {
        inputEl.setAttribute('aria-invalid', 'true');
      }
      if (errEl) {
        errEl.textContent = msg;
      }
      const li = document.createElement('li');
      if (inputEl) {
        const a = document.createElement('a');
        a.href = `#${meta.id}`;
        a.textContent = `${meta.label}: ${msg}`;
        a.addEventListener('click', (e) => {
          e.preventDefault();
          inputEl.focus();
        });
        li.append(a);
      } else {
        li.textContent = msg;
      }
      errorSummaryList.append(li);
    }

    if (errorSummary) {
      errorSummary.hidden = false;
      errorSummary.focus();
    }
  }

  // Bedingtes Pflichtfeld: Anzahl der Hunde nur bei "Ja" sichtbar & aktiv
  function syncDogVisibility() {
    const selected = dogRadios.find((r) => r.checked)?.value || '';
    const isYes = selected === 'yes';
    if (!dogCountGroup || !dogCountInput) return;
    dogCountGroup.hidden = !isYes;
    dogCountInput.disabled = !isYes;
    dogCountInput.required = isYes;
    if (!isYes) {
      dogCountInput.value = '';
      dogCountInput.removeAttribute('aria-invalid');
      const err = document.getElementById('err-dogCount');
      if (err) err.textContent = '';
    }
    updateLiveSummary();
  }

  dogRadios.forEach((r) => r.addEventListener('change', syncDogVisibility));
  dogCountInput?.addEventListener('input', updateLiveSummary);

  // Aufklappbare Programmpunkt-Panels pro Tag
  document.querySelectorAll('[data-day-expand]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const panelId = btn.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      if (!panel) return;
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!expanded));
      panel.hidden = expanded;
      btn.textContent = expanded ? 'Details' : 'Weniger';
    });
  });

  function updateLiveSummary() {
    const sumScope = document.getElementById('sum-scope');
    const sumProgram = document.getElementById('sum-program');
    const sumDog = document.getElementById('sum-dog');

    if (sumScope) {
      const sc = scopeRadios.find((r) => r.checked)?.value;
      sumScope.textContent =
        sc === 'full'
          ? 'Gesamte Veranstaltung (11.–18. Juni 2027)'
          : sc === 'single_days'
            ? 'Einzelne Tage & Programmpunkte'
            : 'Noch nicht gewählt';
    }

    if (sumProgram) {
      const daysSel = dayCheckboxes.filter((d) => d.checked || d.indeterminate).length;
      const itemsSel = itemCheckboxes.filter((cb) => cb.checked).length;
      sumProgram.textContent =
        itemsSel > 0
          ? `${daysSel} von ${dayCheckboxes.length} Tagen · ${itemsSel} Programmpunkt${itemsSel === 1 ? '' : 'e'}`
          : 'Noch keine Programmpunkte gewählt';
    }

    if (sumDog) {
      const dogVal = dogRadios.find((r) => r.checked)?.value;
      if (dogVal === 'yes') {
        const cnt = Number(dogCountInput?.value);
        sumDog.textContent = Number.isInteger(cnt) && cnt > 0 ? `Ja (${cnt} ${cnt === 1 ? 'Hund' : 'Hunde'})` : 'Ja (Anzahl angeben)';
      } else if (dogVal === 'no') {
        sumDog.textContent = 'Nein';
      } else {
        sumDog.textContent = 'Noch nicht angegeben';
      }
    }
  }

  // Programmauswahl-Logik (Gesamte Veranstaltung vs. Einzelne Tage & Programmpunkte)
  function syncDayCardStates() {
    let selectedDayCount = 0;
    let selectedItemCount = 0;

    for (const dayCb of dayCheckboxes) {
      const date = dayCb.value;
      const dayItems = itemCheckboxes.filter((cb) => cb.dataset.day === date);
      const checkedItems = dayItems.filter((cb) => cb.checked);
      selectedItemCount += checkedItems.length;

      if (checkedItems.length === 0) {
        dayCb.checked = false;
        dayCb.indeterminate = false;
      } else if (checkedItems.length === dayItems.length) {
        dayCb.checked = true;
        dayCb.indeterminate = false;
        selectedDayCount += 1;
      } else {
        dayCb.checked = true;
        dayCb.indeterminate = true;
        selectedDayCount += 1;
      }

      const card = dayCb.closest('.reg-day-card');
      if (card) {
        card.classList.toggle('is-selected', checkedItems.length > 0);
        const countEl = card.querySelector('[data-day-count]');
        if (countEl) {
          countEl.textContent = `${checkedItems.length}/${dayItems.length} Pkt.`;
        }
      }
    }

    if (selectionCounter) {
      selectionCounter.textContent = `Ausgewählt: ${selectedDayCount} von ${dayCheckboxes.length} Veranstaltungstagen · ${selectedItemCount} Programmpunkt${selectedItemCount === 1 ? '' : 'e'}`;
    }
    updateLiveSummary();
  }

  scopeRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.value === 'full' && radio.checked) {
        itemCheckboxes.forEach((cb) => {
          cb.checked = true;
        });
        syncDayCardStates();
      } else {
        updateLiveSummary();
      }
    });
  });

  dayCheckboxes.forEach((dayCb) => {
    dayCb.addEventListener('change', () => {
      const date = dayCb.value;
      const shouldCheck = dayCb.checked;
      itemCheckboxes
        .filter((cb) => cb.dataset.day === date)
        .forEach((cb) => {
          cb.checked = shouldCheck;
        });
      // Falls noch kein Teilnahmeumfang gewählt war oder von Gesamt abgewichen wird
      const currentScope = scopeRadios.find((r) => r.checked)?.value;
      if (!currentScope || (!shouldCheck && currentScope === 'full')) {
        const singleRadio = document.getElementById('scope-single');
        if (singleRadio) singleRadio.checked = true;
      }
      syncDayCardStates();
    });
  });

  itemCheckboxes.forEach((itemCb) => {
    itemCb.addEventListener('change', () => {
      const currentScope = scopeRadios.find((r) => r.checked)?.value;
      if (!currentScope) {
        const singleRadio = document.getElementById('scope-single');
        if (singleRadio) singleRadio.checked = true;
      } else if (!itemCb.checked && currentScope === 'full') {
        const allDaysCovered = dayCheckboxes.every((d) =>
          itemCheckboxes.some((cb) => cb.dataset.day === d.value && cb.checked)
        );
        if (!allDaysCovered) {
          const singleRadio = document.getElementById('scope-single');
          if (singleRadio) singleRadio.checked = true;
        }
      }
      syncDayCardStates();
    });
  });

  // Format-Filter (Wanderungen, Fachvorträge, Diskussionsrunden, Kunstausstellung, Austausch)
  function applyCategoryFilter(catId) {
    state.activeCategoryFilter = catId;
    filterPills.forEach((pill) => {
      pill.setAttribute('aria-pressed', String(pill.dataset.formatFilter === catId));
    });
    for (const dayCb of dayCheckboxes) {
      const card = dayCb.closest('.reg-day-card');
      const rows = [...card.querySelectorAll('.reg-item-row')];
      let visibleInDay = 0;
      for (const row of rows) {
        const match = catId === 'all' || row.dataset.category === catId;
        row.hidden = !match;
        if (match) visibleInDay += 1;
      }
      card.hidden = visibleInDay === 0;
      // Bei gezieltem Formatfilter passende Tage automatisch aufklappen
      const expBtn = card.querySelector('[data-day-expand]');
      const panel = expBtn ? document.getElementById(expBtn.getAttribute('aria-controls')) : null;
      if (expBtn && panel && catId !== 'all' && visibleInDay > 0) {
        expBtn.setAttribute('aria-expanded', 'true');
        expBtn.textContent = 'Weniger';
        panel.hidden = false;
      }
    }
  }

  filterPills.forEach((pill) => {
    pill.addEventListener('click', () => applyCategoryFilter(pill.dataset.formatFilter));
  });

  document.getElementById('btn-select-visible')?.addEventListener('click', () => {
    const visibleItems = itemCheckboxes.filter((cb) => !cb.closest('.reg-item-row')?.hidden);
    visibleItems.forEach((cb) => {
      cb.checked = true;
    });
    const allChecked = itemCheckboxes.every((cb) => cb.checked);
    const targetRadio = document.getElementById(allChecked ? 'scope-full' : 'scope-single');
    if (targetRadio) targetRadio.checked = true;
    syncDayCardStates();
  });

  document.getElementById('btn-clear-program')?.addEventListener('click', () => {
    itemCheckboxes.forEach((cb) => {
      cb.checked = false;
    });
    const singleRadio = document.getElementById('scope-single');
    if (singleRadio) singleRadio.checked = true;
    syncDayCardStates();
  });

  function updateAvailabilityUI(availability) {
    if (!availability) return;
    state.availability = availability;

    for (const dayCb of dayCheckboxes) {
      const d = dayCb.value;
      const badge = document.querySelector(`[data-day-cap="${d}"]`);
      const info = availability.days?.[d];
      if (!badge || !info) continue;
      if (info.isFull) {
        badge.textContent = 'Warteliste';
        badge.classList.add('is-full');
      } else {
        badge.textContent = `${info.remaining} Plätze frei`;
        badge.classList.remove('is-full');
      }
    }

    const factAvail = document.getElementById('reg-fact-availability');
    const factSub = document.getElementById('reg-fact-availability-sub');
    const sumAvail = document.getElementById('sum-availability');
    if (factAvail && factSub) {
      if (availability.isEventFull) {
        factAvail.textContent = 'Warteliste aktiv';
        factSub.textContent = 'Automatisches Nachrücken';
      } else {
        factAvail.textContent = `${availability.totalRemaining} / ${availability.totalMax} Plätze`;
        factSub.textContent = 'Aktuell verfügbar';
      }
    }
    if (sumAvail) {
      sumAvail.textContent = availability.isEventFull
        ? 'Kapazität erreicht – automatische Warteliste'
        : `${availability.totalRemaining} von ${availability.totalMax} Plätzen frei`;
    }

    if (state.mode === 'create') {
      if (availability.isEventFull) {
        setBanner(
          'waitlist',
          'Aktuell automatische Warteliste aktiv',
          'Die reguläre Gesamtkapazität ist derzeit ausgeschöpft. Du kannst dich weiterhin anmelden und wirst nach E-Mail-Verifizierung automatisch auf die Warteliste gesetzt.'
        );
      } else if (liveBanner) {
        liveBanner.hidden = true;
      }
    }
  }

  // Cloudflare Turnstile Integration (nur auf /anmeldung-2027 bei konfiguriertem Site-Key)
  function loadTurnstileScript() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-turnstile-script]');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.turnstile));
        existing.addEventListener('error', () => reject(new Error('Turnstile konnte nicht geladen werden.')));
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.turnstileScript = '1';
      script.onload = () => resolve(window.turnstile);
      script.onerror = () => reject(new Error('Turnstile-Skript konnte nicht geladen werden.'));
      document.head.append(script);
    });
  }

  async function initTurnstileWidgets() {
    const statusNote = document.getElementById('turnstile-status-note');
    if (!state.turnstileEnabled || !state.turnstileSiteKey) {
      if (statusNote) {
        statusNote.textContent =
          'Hinweis: Der Spam-Schutz (TURNSTILE_SITE_KEY) ist in dieser Umgebung noch nicht hinterlegt.';
      }
      return;
    }
    try {
      const ts = await loadTurnstileScript();
      const container = document.getElementById('turnstile-container');
      if (container && state.mode === 'create' && state.turnstileWidgetId === null) {
        if (statusNote) statusNote.hidden = true;
        state.turnstileWidgetId = ts.render(container, {
          sitekey: state.turnstileSiteKey,
          theme: 'light',
          language: 'de',
          callback: (token) => {
            state.turnstileToken = token;
            const err = document.getElementById('err-turnstileToken');
            if (err) err.textContent = '';
          },
          'expired-callback': () => {
            state.turnstileToken = '';
          },
          'error-callback': () => {
            state.turnstileToken = '';
          }
        });
      }
    } catch {
      if (statusNote) {
        statusNote.textContent =
          'Das Spam-Schutz-Widget (Cloudflare Turnstile) konnte nicht geladen werden. Bitte prüfe Inhaltsblocker oder deine Internetverbindung.';
      }
    }
  }

  async function ensureRecoverTurnstile() {
    if (!state.turnstileEnabled || !state.turnstileSiteKey || state.recoverTurnstileWidgetId !== null) return;
    try {
      const ts = await loadTurnstileScript();
      const box = document.getElementById('recover-turnstile-container');
      if (box) {
        state.recoverTurnstileWidgetId = ts.render(box, {
          sitekey: state.turnstileSiteKey,
          theme: 'light',
          language: 'de',
          callback: (token) => {
            state.recoverTurnstileToken = token;
          },
          'expired-callback': () => {
            state.recoverTurnstileToken = '';
          }
        });
      }
    } catch {
      // handled on submit
    }
  }

  recoverDetails?.addEventListener('toggle', () => {
    if (recoverDetails.open) ensureRecoverTurnstile();
  });

  function collectFormPayload() {
    const scope = scopeRadios.find((r) => r.checked)?.value || '';
    const selectedItems = itemCheckboxes.filter((cb) => cb.checked).map((cb) => cb.value);
    const selectedDaysSet = new Set();
    dayCheckboxes.forEach((d) => {
      if (d.checked || d.indeterminate) selectedDaysSet.add(d.value);
    });
    itemCheckboxes.forEach((cb) => {
      if (cb.checked) selectedDaysSet.add(cb.dataset.day);
    });

    const bringsDog = dogRadios.find((r) => r.checked)?.value || '';
    const dogCount = bringsDog === 'yes' ? Number(dogCountInput.value) : 0;

    const payload = {
      salutation: document.getElementById('reg-salutation').value.trim(),
      academicTitle: document.getElementById('reg-academic-title').value.trim(),
      firstName: document.getElementById('reg-first-name').value.trim(),
      lastName: document.getElementById('reg-last-name').value.trim(),
      phone: document.getElementById('reg-phone').value.trim(),
      participationScope: scope,
      selectedDays: [...selectedDaysSet].sort(),
      selectedItems,
      arrivalDate: document.getElementById('reg-arrival-date').value.trim(),
      departureDate: document.getElementById('reg-departure-date').value.trim(),
      travelMode: document.getElementById('reg-travel-mode').value.trim(),
      carpoolInterest: document.getElementById('reg-carpool').checked,
      bringsDog,
      dogCount,
      consentMedia: document.getElementById('reg-consent-media')?.checked === true,
      consentNewsletter: document.getElementById('reg-consent-newsletter')?.checked === true
    };

    if (state.mode === 'create') {
      payload.email = document.getElementById('reg-email').value.trim();
      payload.acceptedTerms = document.getElementById('reg-terms').checked;
      payload.acknowledgedPrivacy = document.getElementById('reg-privacy').checked;
      payload.acknowledgedOrgNotes = document.getElementById('reg-org-notes').checked;
      payload.turnstileToken = state.turnstileToken;
    }

    return payload;
  }

  function validateClientSide(payload) {
    const errors = {};
    if (!payload.firstName) errors.firstName = 'Bitte gib deinen Vornamen ein.';
    if (!payload.lastName) errors.lastName = 'Bitte gib deinen Nachnamen ein.';

    if (state.mode === 'create') {
      if (!payload.email) {
        errors.email = 'Bitte gib deine E-Mail-Adresse ein.';
      } else if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(payload.email)) {
        errors.email = 'Bitte gib eine gültige E-Mail-Adresse ein.';
      }
    }

    if (payload.phone && !/^[0-9+\s()/.-]{5,40}$/.test(payload.phone)) {
      errors.phone = 'Bitte gib eine gültige Telefonnummer ein.';
    }

    if (payload.participationScope !== 'full' && payload.participationScope !== 'single_days') {
      errors.participationScope = 'Bitte wähle den gewünschten Teilnahmeumfang aus.';
    } else if (payload.selectedDays.length === 0 || payload.selectedItems.length === 0) {
      errors.selectedItems = 'Bitte wähle mindestens einen Veranstaltungstag und einen öffentlich buchbaren Programmpunkt aus.';
    }

    if (payload.arrivalDate && payload.departureDate && payload.departureDate < payload.arrivalDate) {
      errors.departureDate = 'Das Abreisedatum darf nicht vor dem Anreisedatum liegen.';
    }

    if (payload.bringsDog !== 'yes' && payload.bringsDog !== 'no') {
      errors.bringsDog = 'Bitte wähle aus, ob ein Hund mitgebracht wird (Pflichtfeld).';
    } else if (payload.bringsDog === 'yes') {
      if (!Number.isInteger(payload.dogCount) || payload.dogCount < 1 || payload.dogCount > 5) {
        errors.dogCount = 'Bitte gib die Anzahl der Hunde an (1 bis 5).';
      }
    }

    if (state.mode === 'create') {
      if (!payload.acceptedTerms) {
        errors.acceptedTerms = 'Bitte akzeptiere die Teilnahmebedingungen.';
      }
      if (!payload.acknowledgedPrivacy) {
        errors.acknowledgedPrivacy = 'Bitte bestätige die Kenntnisnahme der Datenschutzhinweise.';
      }
      if (!payload.acknowledgedOrgNotes) {
        errors.acknowledgedOrgNotes = 'Bitte bestätige die Kenntnisnahme der organisatorischen Teilnahmehinweise.';
      }
      if (state.turnstileEnabled && !payload.turnstileToken) {
        errors.turnstileToken = 'Bitte schließe die Spam-Schutz-Prüfung (Cloudflare Turnstile) ab.';
      }
    }

    return errors;
  }

  function renderConfirmationResult(reg, message, mailDispatched) {
    form.hidden = true;
    if (recoverDetails) recoverDetails.hidden = true;
    resultView.hidden = false;
    resultView.textContent = '';

    const isWaitlist = reg.participantStatus === 'warteliste';
    const card = document.createElement('div');
    card.className = 'reg-result-card' + (isWaitlist ? ' is-waitlist' : '');

    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = isWaitlist ? 'Warteliste vorgemerkt' : 'Anmeldung eingegangen';

    const h2 = document.createElement('h2');
    h2.textContent =
      reg.emailVerificationStatus === 'verified'
        ? isWaitlist
          ? 'Aufnahme auf die Warteliste bestätigt'
          : 'Deine Anmeldung ist bestätigt'
        : 'Fast geschafft: Bitte E-Mail-Adresse bestätigen';

    const numBox = document.createElement('div');
    numBox.className = 'reg-number-box';
    numBox.textContent = `Anmeldenummer: ${reg.registrationNumber}`;

    const msgP = document.createElement('p');
    msgP.textContent = message;

    const metaDl = document.createElement('dl');
    metaDl.className = 'program-meta';
    const rows = [
      ['Teilnehmende Person', [reg.salutation, reg.academicTitle, reg.firstName, reg.lastName].filter(Boolean).join(' ')],
      ['E-Mail-Adresse', reg.email],
      ['Teilnehmerstatus', STATUS_TEXT[reg.participantStatus] || reg.participantStatus],
      ['E-Mail-Verifizierung', reg.emailVerificationStatus === 'verified' ? 'Verifiziert' : 'Ausstehend – bitte Link in E-Mail öffnen'],
      ['Gewählte Tage', `${reg.selectedDays.length} Veranstaltungstag(e) · ${reg.selectedItems.length} Programmpunkt(e)`],
      ['Hund mitgebracht', reg.bringsDog === 'yes' ? `Ja (${reg.dogCount})` : 'Nein']
    ];
    for (const [dtText, ddText] of rows) {
      const dt = document.createElement('dt');
      dt.textContent = dtText;
      const dd = document.createElement('dd');
      dd.textContent = ddText;
      metaDl.append(dt, dd);
    }

    card.append(eyebrow, h2, numBox, msgP);

    if (mailDispatched === false) {
      const warn = document.createElement('p');
      warn.className = 'status';
      warn.textContent =
        'Wichtiger Hinweis: Der automatische E-Mail-Versand ist aktuell nicht aktiv. Bitte bewahre deine Anmeldenummer auf und wende dich an info@coexistence-walk.de.';
      card.append(warn);
    }

    card.append(metaDl);

    const actions = document.createElement('div');
    actions.className = 'actions';
    const progLink = document.createElement('a');
    progLink.className = 'btn outline';
    progLink.href = '/programm-2027.html';
    progLink.textContent = 'Zum Programm 2027';
    actions.append(progLink);
    card.append(actions);

    resultView.append(card);
    resultView.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function apiRequest(url, method = 'GET', bodyObj = null, extraHeaders = {}) {
    const headers = {
      'Accept': 'application/json',
      'X-Requested-With': 'CW2027',
      ...extraHeaders
    };
    if (state.csrfToken && method !== 'GET') {
      headers['X-CSRF-Token'] = state.csrfToken;
    }
    const opts = {
      method,
      headers,
      credentials: 'same-origin'
    };
    if (bodyObj !== null) {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(bodyObj);
    }
    const res = await fetch(url, opts);
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = { ok: false, message: `Unerwartete Serverantwort (HTTP ${res.status}).` };
    }
    return { status: res.status, ok: res.ok && data?.ok !== false, data };
  }

  // Formular absenden (Neuanmeldung oder Aktualisierung im Selbstverwaltungsmodus)
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (state.submitting) return;

    clearFieldErrors();
    const payload = collectFormPayload();
    const clientErrors = validateClientSide(payload);
    if (Object.keys(clientErrors).length > 0) {
      showValidationErrors(clientErrors);
      return;
    }

    state.submitting = true;
    const originalBtnText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = state.mode === 'manage' ? 'Änderungen werden gespeichert…' : 'Anmeldung wird übermittelt…';

    try {
      if (state.mode === 'create') {
        const res = await apiRequest('/api/registration', 'POST', payload);
        if (!res.ok) {
          if (window.turnstile && state.turnstileWidgetId !== null) {
            window.turnstile.reset(state.turnstileWidgetId);
            state.turnstileToken = '';
          }
          if (res.data?.code === 'DUPLICATE_REGISTRATION' && recoverDetails) {
            recoverDetails.open = true;
            const recEmail = document.getElementById('recover-email');
            if (recEmail && !recEmail.value) recEmail.value = payload.email;
            ensureRecoverTurnstile();
          }
          showValidationErrors(res.data?.errors, res.data?.message || 'Die Anmeldung konnte nicht abgeschlossen werden.');
          return;
        }
        renderConfirmationResult(res.data.registration, res.data.message, res.data.mailDispatched);
      } else if (state.mode === 'manage') {
        const res = await apiRequest('/api/registration/manage', 'PATCH', payload, {
          'X-Manage-Token': state.manageToken
        });
        if (!res.ok) {
          showValidationErrors(res.data?.errors, res.data?.message || 'Die Änderungen konnten nicht gespeichert werden.');
          return;
        }
        populateManageMode(res.data.registration);
        setBanner('success', 'Änderungen gespeichert', res.data.message);
        liveBanner?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } catch {
      setBanner(
        'error',
        'Verbindungsfehler',
        'Der Anmeldeserver konnte nicht erreicht werden. Bitte prüfe deine Internetverbindung und versuche es erneut.'
      );
    } finally {
      state.submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = originalBtnText;
    }
  });

  // Selbstverwaltungsmodus befüllen (?aktion=verwalten&token=...)
  function populateManageMode(reg) {
    state.currentRegistration = reg;
    if (manageHeader) {
      manageHeader.hidden = false;
      manageHeader.textContent = '';

      const left = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `Anmeldung verwalten · ${reg.registrationNumber}`;
      const sub = document.createElement('div');
      sub.className = 'mini';
      sub.textContent = `Angemeldet am ${new Date(reg.createdAt).toLocaleDateString('de-DE')} · E-Mail: ${reg.email}`;
      left.append(title, sub);

      const badge = document.createElement('span');
      badge.className = `status-pill st-${reg.participantStatus}`;
      badge.textContent = STATUS_TEXT[reg.participantStatus] || reg.participantStatus;

      manageHeader.append(left, badge);
    }

    document.getElementById('reg-salutation').value = reg.salutation || '';
    document.getElementById('reg-academic-title').value = reg.academicTitle || '';
    document.getElementById('reg-first-name').value = reg.firstName || '';
    document.getElementById('reg-last-name').value = reg.lastName || '';
    const emailInput = document.getElementById('reg-email');
    emailInput.value = reg.email || '';
    emailInput.readOnly = true;
    document.getElementById('reg-phone').value = reg.phone || '';

    const scopeRadio = document.getElementById(reg.participationScope === 'full' ? 'scope-full' : 'scope-single');
    if (scopeRadio) scopeRadio.checked = true;

    const itemSet = new Set(reg.selectedItems || []);
    itemCheckboxes.forEach((cb) => {
      cb.checked = itemSet.has(cb.value);
    });
    syncDayCardStates();

    document.getElementById('reg-arrival-date').value = reg.arrivalDate || '';
    document.getElementById('reg-departure-date').value = reg.departureDate || '';
    document.getElementById('reg-travel-mode').value = reg.travelMode || '';
    document.getElementById('reg-carpool').checked = Boolean(reg.carpoolInterest);

    dogRadios.forEach((r) => {
      r.checked = r.value === reg.bringsDog;
    });
    syncDogVisibility();
    if (reg.bringsDog === 'yes') {
      dogCountInput.value = String(reg.dogCount || 1);
    }

    const mediaEl = document.getElementById('reg-consent-media');
    if (mediaEl) mediaEl.checked = Boolean(reg.consentMedia);
    const newsEl = document.getElementById('reg-consent-newsletter');
    if (newsEl) newsEl.checked = Boolean(reg.consentNewsletter);

    if (legalFieldset) legalFieldset.hidden = true;
    if (turnstileSection) turnstileSection.hidden = true;
    if (recoverDetails) recoverDetails.hidden = true;
    if (dangerZone) dangerZone.hidden = false;

    const isCancelled = reg.participantStatus === 'storniert';
    submitBtn.textContent = 'Änderungen speichern';
    submitBtn.disabled = isCancelled;
    const cancelBtn = document.getElementById('btn-cancel-registration');
    if (cancelBtn) cancelBtn.hidden = isCancelled;

    if (isCancelled) {
      setBanner('waitlist', 'Diese Anmeldung ist storniert', 'Du kannst deine gespeicherten Daten unten bei Bedarf vollständig gemäß DSGVO löschen.');
    }
  }

  // Stornierung & DSGVO-Löschung im Selbstverwaltungsmodus
  document.getElementById('btn-cancel-registration')?.addEventListener('click', async () => {
    if (!state.manageToken) return;
    const confirmed = window.confirm(
      'Möchtest du deine Anmeldung für den COEXISTENCE WALK 2027 wirklich verbindlich stornieren? Dein Platz wird anschließend für die Warteliste freigegeben.'
    );
    if (!confirmed) return;

    const res = await apiRequest('/api/registration/cancel', 'POST', {}, {
      'X-Manage-Token': state.manageToken
    });
    if (!res.ok) {
      setBanner('error', 'Stornierung fehlgeschlagen', res.data?.message || 'Bitte versuche es erneut.');
      return;
    }
    populateManageMode(res.data.registration);
    setBanner('success', 'Anmeldung storniert', res.data.message);
  });

  document.getElementById('btn-delete-gdpr')?.addEventListener('click', async () => {
    if (!state.manageToken) return;
    const confirmed = window.confirm(
      'Möchtest du deine Anmeldung und sämtliche gespeicherten personenbezogenen Daten unwiderruflich gemäß DSGVO löschen? Dieser Vorgang kann nicht rückgängig gemacht werden.'
    );
    if (!confirmed) return;

    const res = await apiRequest('/api/registration/manage', 'DELETE', null, {
      'X-Manage-Token': state.manageToken
    });
    if (!res.ok) {
      setBanner('error', 'Löschung fehlgeschlagen', res.data?.message || 'Bitte versuche es erneut.');
      return;
    }
    state.manageToken = '';
    form.hidden = true;
    if (manageHeader) manageHeader.hidden = true;
    if (dangerZone) dangerZone.hidden = true;
    setBanner('success', 'Daten vollständig gelöscht', res.data.message);
  });

  // Verwaltungslink erneut anfordern
  document.getElementById('recover-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const emailEl = document.getElementById('recover-email');
    const feedback = document.getElementById('recover-feedback');
    const btn = document.getElementById('recover-submit-btn');
    if (!emailEl || !feedback || !btn) return;

    feedback.textContent = '';
    const email = emailEl.value.trim();
    if (!email) {
      feedback.textContent = 'Bitte gib deine bei der Anmeldung verwendete E-Mail-Adresse ein.';
      return;
    }
    if (state.turnstileEnabled && !state.recoverTurnstileToken) {
      feedback.textContent = 'Bitte bestätige zunächst die Spam-Schutz-Prüfung.';
      return;
    }

    btn.disabled = true;
    try {
      const res = await apiRequest('/api/registration/request-link', 'POST', {
        email,
        turnstileToken: state.recoverTurnstileToken
      });
      feedback.textContent = res.data?.message || 'Anfrage verarbeitet.';
      if (window.turnstile && state.recoverTurnstileWidgetId !== null) {
        window.turnstile.reset(state.recoverTurnstileWidgetId);
        state.recoverTurnstileToken = '';
      }
    } catch {
      feedback.textContent = 'Verbindungsfehler beim Anfordern des Links.';
    } finally {
      btn.disabled = false;
    }
  });

  // E-Mail-Verifizierung durchführen (?aktion=verifizieren&token=...)
  async function handleVerificationFlow(rawToken) {
    state.mode = 'verify';
    form.hidden = true;
    if (recoverDetails) recoverDetails.hidden = true;
    if (verifyView) {
      verifyView.hidden = false;
      verifyView.textContent = '';
      const p = document.createElement('p');
      p.className = 'status';
      p.textContent = 'Deine E-Mail-Adresse wird bestätigt…';
      verifyView.append(p);
    }

    const res = await apiRequest('/api/registration/verify', 'POST', { token: rawToken });
    if (verifyView) verifyView.hidden = true;

    if (!res.ok) {
      setBanner('error', 'E-Mail-Verifizierung nicht möglich', res.data?.message || 'Der Link ist ungültig oder abgelaufen.');
      if (recoverDetails) recoverDetails.hidden = false;
      return;
    }

    renderConfirmationResult(res.data.registration, res.data.message, res.data.mailDispatched);
  }

  // Selbstverwaltung laden (?aktion=verwalten&token=...)
  async function handleManageFlow(rawToken) {
    state.mode = 'manage';
    state.manageToken = rawToken;
    setBanner('', 'Anmeldedaten werden geladen…', 'Einen Moment bitte.');

    const res = await apiRequest('/api/registration/manage', 'GET', null, {
      'X-Manage-Token': rawToken
    });

    if (!res.ok) {
      form.hidden = true;
      setBanner('error', 'Verwaltungslink ungültig', res.data?.message || 'Deine Anmeldung konnte nicht geladen werden.');
      if (recoverDetails) recoverDetails.hidden = false;
      return;
    }

    if (res.data.availability) {
      updateAvailabilityUI(res.data.availability);
    }
    setBanner(
      '',
      'Persönlicher Selbstverwaltungsbereich',
      'Hier kannst du deine Angaben, gewählten Veranstaltungstage, Programmpunkte und freiwilligen Einwilligungen anpassen, deine Teilnahme stornieren oder deine Daten löschen.'
    );
    populateManageMode(res.data.registration);
  }

  // Initialisierung
  async function bootstrap() {
    syncDogVisibility();
    syncDayCardStates();

    const params = new URLSearchParams(window.location.search);
    const action = params.get('aktion') || '';
    const rawToken = (params.get('token') || '').trim();

    // Geheimen Token sofort aus der Browser-Adresszeile / Historie entfernen
    if (rawToken && window.history?.replaceState) {
      const cleanUrl = window.location.pathname + (action ? `?aktion=${encodeURIComponent(action)}` : '');
      window.history.replaceState({}, document.title, cleanUrl);
    }

    try {
      const cfg = await apiRequest('/api/registration/config', 'GET');
      if (cfg.ok && cfg.data) {
        state.csrfToken = cfg.data.csrfToken || '';
        state.turnstileEnabled = Boolean(cfg.data.turnstile?.enabled);
        state.turnstileSiteKey = cfg.data.turnstile?.siteKey || '';
        if (cfg.data.availability) {
          updateAvailabilityUI(cfg.data.availability);
        }
        if (!cfg.data.dbReady) {
          setBanner(
            'waitlist',
            'Technischer Hinweis zur Vorschauumgebung',
            'Die Datenbankanbindung (Cloudflare D1) ist auf diesem Host noch nicht aktiviert. Das vollständige Formular kann besichtigt werden; eine Speicherung setzt die konfigurierte D1-Datenbank voraus.'
          );
        }
      }
    } catch {
      // Statische Vorschau ohne aktiven API-Server bleibt vollständig bedien- und inspizierbar
    }

    if (action === 'verifizieren' && /^[0-9a-f]{64}$/.test(rawToken)) {
      await handleVerificationFlow(rawToken);
      return;
    }

    if (action === 'verwalten' && /^[0-9a-f]{64}$/.test(rawToken)) {
      await handleManageFlow(rawToken);
      return;
    }

    await initTurnstileWidgets();
  }

  bootstrap();
})();

