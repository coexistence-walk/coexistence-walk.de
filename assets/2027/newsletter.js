'use strict';

(() => {
  const root = document.getElementById('cw2027-newsletter-app');
  if (!root) return;

  const state = {
    csrfToken: '',
    turnstileEnabled: false,
    turnstileSiteKey: '',
    turnstileWidgetId: null,
    turnstileToken: '',
    submitting: false
  };

  const form = document.getElementById('nl-form');
  const banner = document.getElementById('nl-banner');
  const submitBtn = document.getElementById('nl-submit-btn');

  function setBanner(type, title, text) {
    if (!banner) return;
    banner.hidden = false;
    banner.className = 'reg-banner' + (type ? ` is-${type}` : '');
    banner.textContent = '';
    const box = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = title;
    const p = document.createElement('p');
    p.textContent = text;
    box.append(strong, p);
    banner.append(box);
  }

  function clearErrors() {
    document.querySelectorAll('#cw2027-newsletter-app .reg-field-error').forEach((el) => {
      el.textContent = '';
    });
    document.querySelectorAll('#cw2027-newsletter-app [aria-invalid="true"]').forEach((el) => {
      el.removeAttribute('aria-invalid');
    });
  }

  function showErrors(errorsObj, fallback) {
    clearErrors();
    const entries = Object.entries(errorsObj || {});
    if (entries.length === 0 && fallback) {
      setBanner('error', 'Hinweis', fallback);
      return;
    }
    const idMap = {
      email: 'nl-email',
      firstName: 'nl-first-name',
      consentNewsletter: 'nl-consent',
      acknowledgedPrivacy: 'nl-privacy',
      turnstileToken: 'nl-turnstile-container'
    };
    let firstEl = null;
    for (const [key, msg] of entries) {
      const errEl = document.getElementById(`err-nl-${key}`);
      if (errEl) errEl.textContent = msg;
      const inp = idMap[key] ? document.getElementById(idMap[key]) : null;
      if (inp && inp.tagName !== 'DIV') {
        inp.setAttribute('aria-invalid', 'true');
        if (!firstEl) firstEl = inp;
      }
    }
    if (firstEl) firstEl.focus();
  }

  async function api(url, method = 'GET', bodyObj = null) {
    const headers = {
      'Accept': 'application/json',
      'X-Requested-With': 'CW2027'
    };
    if (state.csrfToken && method !== 'GET') headers['X-CSRF-Token'] = state.csrfToken;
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
      data = { ok: false, message: `Unerwartete Serverantwort (HTTP ${res.status}).` };
    }
    return { status: res.status, ok: res.ok && data?.ok !== false, data };
  }

  function loadTurnstileScript() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-turnstile-script]');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.turnstile));
        existing.addEventListener('error', () => reject(new Error('Turnstile Fehler')));
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.defer = true;
      s.dataset.turnstileScript = '1';
      s.onload = () => resolve(window.turnstile);
      s.onerror = () => reject(new Error('Turnstile Fehler'));
      document.head.append(s);
    });
  }

  async function initTurnstile() {
    const note = document.getElementById('nl-turnstile-note');
    if (!state.turnstileEnabled || !state.turnstileSiteKey) {
      if (note) note.textContent = 'Hinweis: Cloudflare Turnstile (TURNSTILE_SITE_KEY) ist in dieser Umgebung nicht aktiv.';
      return;
    }
    try {
      const ts = await loadTurnstileScript();
      const box = document.getElementById('nl-turnstile-container');
      if (box && state.turnstileWidgetId === null) {
        if (note) note.hidden = true;
        state.turnstileWidgetId = ts.render(box, {
          sitekey: state.turnstileSiteKey,
          theme: 'light',
          language: 'de',
          callback: (token) => {
            state.turnstileToken = token;
            const err = document.getElementById('err-nl-turnstileToken');
            if (err) err.textContent = '';
          },
          'expired-callback': () => { state.turnstileToken = ''; },
          'error-callback': () => { state.turnstileToken = ''; }
        });
      }
    } catch {
      if (note) note.textContent = 'Das Spam-Schutz-Widget konnte nicht geladen werden.';
    }
  }

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.submitting) return;
    clearErrors();

    const payload = {
      email: document.getElementById('nl-email').value.trim(),
      firstName: document.getElementById('nl-first-name').value.trim(),
      consentNewsletter: document.getElementById('nl-consent').checked,
      acknowledgedPrivacy: document.getElementById('nl-privacy').checked,
      turnstileToken: state.turnstileToken
    };

    const errs = {};
    if (!payload.email || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(payload.email)) {
      errs.email = 'Bitte gib eine gültige E-Mail-Adresse ein.';
    }
    if (!payload.consentNewsletter) {
      errs.consentNewsletter = 'Bitte bestätige deine freiwillige Einwilligung zum Erhalt des Newsletters.';
    }
    if (!payload.acknowledgedPrivacy) {
      errs.acknowledgedPrivacy = 'Bitte bestätige die Kenntnisnahme der Datenschutzhinweise.';
    }
    if (state.turnstileEnabled && !payload.turnstileToken) {
      errs.turnstileToken = 'Bitte schließe die Spam-Schutz-Prüfung ab.';
    }
    if (Object.keys(errs).length > 0) {
      showErrors(errs);
      return;
    }

    state.submitting = true;
    const origLabel = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Wird übermittelt…';

    try {
      const res = await api('/api/newsletter', 'POST', payload);
      if (!res.ok) {
        if (window.turnstile && state.turnstileWidgetId !== null) {
          window.turnstile.reset(state.turnstileWidgetId);
          state.turnstileToken = '';
        }
        showErrors(res.data?.errors, res.data?.message || 'Anmeldung zum Newsletter fehlgeschlagen.');
        return;
      }
      form.hidden = true;
      setBanner('success', 'Fast geschafft – bitte E-Mail bestätigen', res.data.message);
      banner?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      setBanner('error', 'Verbindungsfehler', 'Der Server konnte nicht erreicht werden. Bitte versuche es erneut.');
    } finally {
      state.submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = origLabel;
    }
  });

  async function bootstrap() {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('aktion') || '';
    const token = (params.get('token') || '').trim();

    if (token && window.history?.replaceState) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    try {
      const cfg = await api('/api/newsletter', 'GET');
      if (cfg.ok && cfg.data) {
        state.csrfToken = cfg.data.csrfToken || '';
        state.turnstileEnabled = Boolean(cfg.data.turnstile?.enabled);
        state.turnstileSiteKey = cfg.data.turnstile?.siteKey || '';
      }
    } catch {
      // static preview fallback
    }

    if ((action === 'bestaetigen' || action === 'abmelden') && /^[0-9a-f]{64}$/.test(token)) {
      form.hidden = true;
      setBanner('', 'Anfrage wird verarbeitet…', 'Einen Moment bitte.');
      const apiAction = action === 'bestaetigen' ? 'verify' : 'unsubscribe';
      const res = await api('/api/newsletter/action', 'POST', { action: apiAction, token });
      if (res.ok) {
        setBanner('success', action === 'bestaetigen' ? 'Newsletter bestätigt' : 'Abmeldung abgeschlossen', res.data.message);
      } else {
        setBanner('error', 'Aktion nicht möglich', res.data?.message || 'Der Link ist ungültig oder abgelaufen.');
      }
      return;
    }

    await initTurnstile();
  }

  bootstrap();
})();

