import {
  PROGRAM_CATALOG,
  VALID_DAY_DATES,
  BOOKABLE_ITEMS_BY_ID,
  BOOKABLE_ITEM_IDS_BY_DAY
} from './program-catalog.js';

const ALLOWED_SALUTATIONS = new Set(['', 'Frau', 'Herr', 'Divers']);
const ALLOWED_TRAVEL_MODES = new Set(['', 'pkw', 'bahn', 'fahrrad', 'zu_fuss', 'sonstiges']);

// Ausdrücklich ausgeschlossene Felder laut Spezifikation (Datensparsamkeit)
const FORBIDDEN_FIELDS = new Set([
  'wohnort', 'city', 'stadt', 'ort', 'plz', 'postalcode', 'zip', 'street', 'strasse', 'adresse', 'address',
  'land', 'country',
  'organisation', 'organization', 'verein', 'institution', 'company', 'firma',
  'funktion', 'function', 'role', 'rolle', 'taetigkeit', 'occupation', 'beruf', 'job',
  'artderteilnahme', 'participationtype', 'teilnahmeart',
  'fachlicherhintergrund', 'background', 'expertise',
  'shuttle', 'shuttleservice', 'shuttle_service',
  'gepaeck', 'gepaecktransfer', 'luggage', 'luggagetransfer',
  'unterstuetzung', 'unterstuetzungsbedarf', 'supportneeds', 'accessibilityneeds',
  'hinweise', 'organisatorischehinweise', 'sonstigehinweise', 'notes', 'message', 'kommentar', 'comment'
]);

const ALLOWED_CREATE_KEYS = new Set([
  'salutation',
  'academicTitle',
  'firstName',
  'lastName',
  'email',
  'phone',
  'participationScope',
  'selectedDays',
  'selectedItems',
  'arrivalDate',
  'departureDate',
  'travelMode',
  'carpoolInterest',
  'bringsDog',
  'dogCount',
  'acceptedTerms',
  'acknowledgedPrivacy',
  'acknowledgedOrgNotes',
  'consentMedia',
  'consentNewsletter',
  'turnstileToken'
]);

const ALLOWED_UPDATE_KEYS = new Set([
  'salutation',
  'academicTitle',
  'firstName',
  'lastName',
  'phone',
  'participationScope',
  'selectedDays',
  'selectedItems',
  'arrivalDate',
  'departureDate',
  'travelMode',
  'carpoolInterest',
  'bringsDog',
  'dogCount',
  'consentMedia',
  'consentNewsletter'
]);

function cleanSingleLine(val, maxLen = 120) {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function hasHtmlMarkers(str) {
  return /[<>]/.test(str);
}

function isValidIsoDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isValidEmail(email) {
  if (typeof email !== 'string' || email.length < 5 || email.length > 254) return false;
  if (/[\s<>()[\]\\,;:]/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || local.length > 64 || !domain || domain.length < 3) return false;
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return false;
  const labels = domain.split('.');
  if (labels.length < 2 || labels[labels.length - 1].length < 2) return false;
  return labels.every((l) => /^[a-z0-9-]+$/i.test(l) && !l.startsWith('-') && !l.endsWith('-'));
}

export function validateRegistrationPayload(body, mode = 'create') {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      errors: {},
      message: 'Ungültiges Anfrageformat.'
    };
  }

  const allowedSet = mode === 'create' ? ALLOWED_CREATE_KEYS : ALLOWED_UPDATE_KEYS;
  for (const key of Object.keys(body)) {
    const normalized = key.toLowerCase().replace(/[_-]/g, '');
    if (FORBIDDEN_FIELDS.has(normalized)) {
      return {
        ok: false,
        errors: { [key]: 'Dieses Feld ist aus Gründen der Datensparsamkeit nicht zulässig.' },
        message: `Unzulässiges Formularfeld: ${key}`
      };
    }
    if (!allowedSet.has(key)) {
      return {
        ok: false,
        errors: { [key]: 'Unbekanntes Formularfeld.' },
        message: `Unbekanntes Formularfeld: ${key}`
      };
    }
  }

  const errors = {};

  // 1. Persönliche Angaben
  const salutation = cleanSingleLine(body.salutation, 20);
  if (!ALLOWED_SALUTATIONS.has(salutation)) {
    errors.salutation = 'Bitte wähle eine gültige Anrede.';
  }

  const academicTitle = cleanSingleLine(body.academicTitle, 60);
  if (hasHtmlMarkers(academicTitle)) {
    errors.academicTitle = 'Der akademische Titel enthält ungültige Sonderzeichen.';
  }

  const firstName = cleanSingleLine(body.firstName, 100);
  if (!firstName) {
    errors.firstName = 'Bitte gib deinen Vornamen ein.';
  } else if (hasHtmlMarkers(firstName)) {
    errors.firstName = 'Der Vorname enthält ungültige Zeichen.';
  }

  const lastName = cleanSingleLine(body.lastName, 100);
  if (!lastName) {
    errors.lastName = 'Bitte gib deinen Nachnamen ein.';
  } else if (hasHtmlMarkers(lastName)) {
    errors.lastName = 'Der Nachname enthält ungültige Zeichen.';
  }

  let email = '';
  let emailNormalized = '';
  if (mode === 'create') {
    email = cleanSingleLine(body.email, 254);
    emailNormalized = email.toLowerCase();
    if (!email) {
      errors.email = 'Bitte gib deine E-Mail-Adresse ein.';
    } else if (!isValidEmail(emailNormalized)) {
      errors.email = 'Bitte gib eine gültige E-Mail-Adresse ein.';
    }
  }

  const phone = cleanSingleLine(body.phone, 40);
  if (phone && !/^[0-9+\s()/.-]{5,40}$/.test(phone)) {
    errors.phone = 'Bitte gib eine gültige Telefonnummer ein (nur Ziffern, +, Leerzeichen, - oder /).';
  }

  // 2. Veranstaltungsprogramm 2027
  const participationScope = cleanSingleLine(body.participationScope, 20);
  if (participationScope !== 'full' && participationScope !== 'single_days') {
    errors.participationScope = 'Bitte wähle aus, ob du an der gesamten Veranstaltung oder an einzelnen Tagen teilnehmen möchtest.';
  }

  const rawDays = Array.isArray(body.selectedDays) ? body.selectedDays : [];
  const rawItems = Array.isArray(body.selectedItems) ? body.selectedItems : [];

  let selectedDays = [];
  let selectedItems = [];

  if (participationScope === 'full') {
    selectedDays = PROGRAM_CATALOG.days.map((d) => d.date);
    if (rawItems.length === 0) {
      selectedItems = Array.from(BOOKABLE_ITEMS_BY_ID.keys());
    } else {
      const uniqueItems = [];
      const seen = new Set();
      for (const id of rawItems) {
        const cleanId = cleanSingleLine(id, 80);
        if (!BOOKABLE_ITEMS_BY_ID.has(cleanId)) {
          errors.selectedItems = 'Ein ausgewählter Programmpunkt ist nicht öffentlich buchbar oder existiert nicht.';
          break;
        }
        if (!seen.has(cleanId)) {
          seen.add(cleanId);
          uniqueItems.push(cleanId);
        }
      }
      selectedItems = uniqueItems;
      if (!errors.selectedItems && selectedItems.length === 0) {
        errors.selectedItems = 'Bitte wähle mindestens einen öffentlich buchbaren Programmpunkt aus.';
      }
    }
  } else if (participationScope === 'single_days') {
    const daySet = new Set();
    for (const d of rawDays) {
      const cleanDate = cleanSingleLine(d, 20);
      if (!VALID_DAY_DATES.has(cleanDate)) {
        errors.selectedDays = 'Mindestens ein ausgewählter Veranstaltungstag liegt außerhalb des Programms 2027.';
        break;
      }
      daySet.add(cleanDate);
    }

    const itemSet = new Set();
    for (const id of rawItems) {
      const cleanId = cleanSingleLine(id, 80);
      const itemMeta = BOOKABLE_ITEMS_BY_ID.get(cleanId);
      if (!itemMeta) {
        errors.selectedItems = 'Ein ausgewählter Programmpunkt ist nicht öffentlich buchbar oder existiert nicht.';
        break;
      }
      itemSet.add(cleanId);
      daySet.add(itemMeta.dayDate);
    }

    selectedDays = Array.from(daySet).sort();

    // Wenn ein Tag angehakt wurde, aber noch keine einzelnen Unterpunkte übergeben wurden,
    // prüfen wir, ob für jeden gewählten Tag mindestens ein buchbarer Programmpunkt gewählt ist.
    if (!errors.selectedDays && !errors.selectedItems) {
      if (selectedDays.length === 0) {
        errors.selectedDays = 'Bitte wähle mindestens einen Veranstaltungstag aus.';
      } else if (itemSet.size === 0) {
        errors.selectedItems = 'Bitte wähle mindestens einen öffentlich buchbaren Programmpunkt aus.';
      } else {
        for (const dayDate of selectedDays) {
          const dayBookableIds = BOOKABLE_ITEM_IDS_BY_DAY.get(dayDate) || [];
          const hasAnyOnDay = dayBookableIds.some((id) => itemSet.has(id));
          if (!hasAnyOnDay) {
            errors.selectedItems = `Bitte wähle für den ausgewählten Tag (${dayDate.split('-').reverse().join('.')}) mindestens einen Programmpunkt aus oder wähle den Tag ab.`;
            break;
          }
        }
      }
    }
    selectedItems = Array.from(itemSet);
  }

  // 3. Organisation und Anreise
  const arrivalDate = cleanSingleLine(body.arrivalDate, 12);
  if (arrivalDate) {
    if (!isValidIsoDate(arrivalDate) || arrivalDate < '2027-06-01' || arrivalDate > '2027-06-25') {
      errors.arrivalDate = 'Bitte gib ein gültiges Anreisedatum im Juni 2027 ein.';
    }
  }

  const departureDate = cleanSingleLine(body.departureDate, 12);
  if (departureDate) {
    if (!isValidIsoDate(departureDate) || departureDate < '2027-06-01' || departureDate > '2027-06-30') {
      errors.departureDate = 'Bitte gib ein gültiges Abreisedatum im Juni 2027 ein.';
    }
  }

  if (arrivalDate && departureDate && !errors.arrivalDate && !errors.departureDate && departureDate < arrivalDate) {
    errors.departureDate = 'Das Abreisedatum darf nicht vor dem Anreisedatum liegen.';
  }

  const travelMode = cleanSingleLine(body.travelMode, 20);
  if (!ALLOWED_TRAVEL_MODES.has(travelMode)) {
    errors.travelMode = 'Bitte wähle eine gültige Anreiseart.';
  }

  const carpoolInterest = body.carpoolInterest === true;

  const bringsDog = cleanSingleLine(body.bringsDog, 10);
  if (bringsDog !== 'yes' && bringsDog !== 'no') {
    errors.bringsDog = 'Bitte gib an, ob ein Hund mitgebracht wird (Pflichtfeld).';
  }

  let dogCount = 0;
  if (bringsDog === 'yes') {
    const parsedCount = Number(body.dogCount);
    if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 5) {
      errors.dogCount = 'Bitte gib die Anzahl der mitgebrachten Hunde als ganze Zahl zwischen 1 und 5 an.';
    } else {
      dogCount = parsedCount;
    }
  } else if (bringsDog === 'no') {
    dogCount = 0;
  }

  // 4. Rechtliches und Datenschutz
  if (mode === 'create') {
    if (body.acceptedTerms !== true) {
      errors.acceptedTerms = 'Bitte akzeptiere die Teilnahmebedingungen, um fortzufahren.';
    }
    if (body.acknowledgedPrivacy !== true) {
      errors.acknowledgedPrivacy = 'Bitte bestätige die Kenntnisnahme der Datenschutzhinweise.';
    }
    if (body.acknowledgedOrgNotes !== true) {
      errors.acknowledgedOrgNotes = 'Bitte bestätige die Kenntnisnahme der organisatorischen Teilnahmehinweise.';
    }
  }

  if (body.consentMedia !== undefined && typeof body.consentMedia !== 'boolean') {
    errors.consentMedia = 'Ungültiger Wert für die Foto- und Videoeinwilligung.';
  }
  if (body.consentNewsletter !== undefined && typeof body.consentNewsletter !== 'boolean') {
    errors.consentNewsletter = 'Ungültiger Wert für die Newsletter-Einwilligung.';
  }

  const consentMedia = body.consentMedia === true;
  const consentNewsletter = body.consentNewsletter === true;

  if (Object.keys(errors).length > 0) {
    return {
      ok: false,
      errors,
      message: 'Bitte überprüfe die markierten Eingabefelder.'
    };
  }

  return {
    ok: true,
    data: {
      salutation,
      academicTitle,
      firstName,
      lastName,
      email,
      emailNormalized,
      phone,
      participationScope,
      selectedDays,
      selectedItems,
      arrivalDate,
      departureDate,
      travelMode,
      carpoolInterest,
      bringsDog,
      dogCount,
      consentMedia,
      consentNewsletter,
      turnstileToken: mode === 'create' ? cleanSingleLine(body.turnstileToken, 4096) : ''
    }
  };
}

export function validateEmailOnly(rawEmail) {
  const email = cleanSingleLine(rawEmail, 254).toLowerCase();
  if (!email || !isValidEmail(email)) {
    return { ok: false, message: 'Bitte gib eine gültige E-Mail-Adresse ein.' };
  }
  return { ok: true, email };
}

