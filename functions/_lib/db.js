import { PROGRAM_CATALOG, DAY_BY_DATE, BOOKABLE_ITEMS_BY_ID } from './program-catalog.js';

export function getDefaultCapacities(env) {
  const maxParticipants = Math.max(1, parseInt(env?.CW2027_MAX_PARTICIPANTS || '120', 10) || 120);
  const maxDogs = Math.max(0, parseInt(env?.CW2027_MAX_DOGS || '25', 10) || 25);
  return { maxParticipants, maxDogs };
}

export function getUnverifiedTtlHours(env) {
  const h = parseInt(env?.CW2027_UNVERIFIED_TTL_HOURS || '48', 10);
  return Number.isInteger(h) && h >= 1 && h <= 336 ? h : 48;
}

export async function logAudit(env, registrationNumber, actor, action, details = '') {
  if (!env?.DB) return;
  try {
    await env.DB.prepare(
      'INSERT INTO audit_logs (created_at, registration_number, actor, action, details) VALUES (?, ?, ?, ?, ?)'
    ).bind(new Date().toISOString(), registrationNumber || null, actor, action, String(details).slice(0, 500)).run();
  } catch {
    // Audit-Fehler blockieren den Hauptprozess nicht
  }
}

export async function cleanupExpiredUnverified(env) {
  if (!env?.DB) return 0;
  const nowIso = new Date().toISOString();
  const expired = await env.DB.prepare(
    `SELECT id, registration_number FROM registrations
     WHERE email_verification_status = 'pending'
       AND verify_token_expires_at IS NOT NULL
       AND verify_token_expires_at < ?`
  ).bind(nowIso).all();

  const rows = expired?.results || [];
  for (const r of rows) {
    await env.DB.prepare('DELETE FROM registrations WHERE id = ?').bind(r.id).run();
    await logAudit(env, r.registration_number, 'system', 'expired_unverified_deleted', 'Verifizierungsfrist abgelaufen');
  }
  return rows.length;
}

export async function getCapacityMap(env) {
  const defaults = getDefaultCapacities(env);
  const map = {
    event_total: defaults.maxParticipants,
    dogs_total: defaults.maxDogs
  };
  for (const day of PROGRAM_CATALOG.days) {
    map[`day:${day.date}`] = defaults.maxParticipants;
  }
  if (!env?.DB) return map;

  const res = await env.DB.prepare('SELECT scope_key, max_capacity FROM capacity_config').all();
  for (const row of res?.results || []) {
    const cap = Number(row.max_capacity);
    if (Number.isInteger(cap) && cap >= 0) {
      map[row.scope_key] = cap;
    }
  }
  return map;
}

export async function computeAvailability(env, excludeId = null) {
  await cleanupExpiredUnverified(env);
  const capacities = await getCapacityMap(env);

  let query = `
    SELECT id, participant_status, selected_days_json, dog_count
    FROM registrations
    WHERE participant_status IN ('eingegangen', 'bestaetigt', 'warteliste')
  `;
  const binds = [];
  if (excludeId) {
    query += ' AND id != ?';
    binds.push(excludeId);
  }

  const stmt = env.DB.prepare(query);
  const res = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
  const rows = res?.results || [];

  let activeParticipants = 0;
  let activeDogs = 0;
  let waitlistParticipants = 0;
  const dayActiveCounts = {};
  for (const day of PROGRAM_CATALOG.days) {
    dayActiveCounts[day.date] = 0;
  }

  for (const row of rows) {
    if (row.participant_status === 'warteliste') {
      waitlistParticipants += 1;
      continue;
    }
    activeParticipants += 1;
    activeDogs += Number(row.dog_count) || 0;
    try {
      const days = JSON.parse(row.selected_days_json || '[]');
      if (Array.isArray(days)) {
        for (const d of days) {
          if (dayActiveCounts[d] !== undefined) {
            dayActiveCounts[d] += 1;
          }
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }

  const daysAvailability = {};
  for (const day of PROGRAM_CATALOG.days) {
    const maxDay = capacities[`day:${day.date}`] ?? capacities.event_total;
    const used = dayActiveCounts[day.date] || 0;
    daysAvailability[day.date] = {
      max: maxDay,
      used,
      remaining: Math.max(0, maxDay - used),
      isFull: used >= maxDay
    };
  }

  return {
    capacities,
    totalMax: capacities.event_total,
    totalUsed: activeParticipants,
    totalRemaining: Math.max(0, capacities.event_total - activeParticipants),
    isEventFull: activeParticipants >= capacities.event_total,
    dogsMax: capacities.dogs_total,
    dogsUsed: activeDogs,
    dogsRemaining: Math.max(0, capacities.dogs_total - activeDogs),
    isDogsFull: activeDogs >= capacities.dogs_total,
    waitlistCount: waitlistParticipants,
    days: daysAvailability
  };
}

export function evaluateWaitlistNeed(availability, selectedDays, dogCount) {
  const reasons = [];
  if (availability.totalUsed >= availability.totalMax) {
    reasons.push('Gesamtkapazität der Veranstaltung erreicht');
  }
  if (dogCount > 0 && availability.dogsUsed + dogCount > availability.dogsMax) {
    reasons.push('Maximale Kapazität für mitgebrachte Hunde erreicht');
  }
  const fullDays = [];
  for (const d of selectedDays) {
    const dayInfo = availability.days[d];
    if (dayInfo && dayInfo.used >= dayInfo.max) {
      const label = DAY_BY_DATE.get(d)?.dateLabel || d;
      fullDays.push(label);
    }
  }
  if (fullDays.length > 0) {
    reasons.push(`Tageskapazität erreicht (${fullDays.join(', ')})`);
  }
  return {
    shouldWaitlist: reasons.length > 0,
    reason: reasons.join('; ')
  };
}

export async function allocateRegistrationNumber(env) {
  await env.DB.prepare(
    'INSERT OR IGNORE INTO registration_sequence (event_year, last_number) VALUES (2027, 0)'
  ).run();

  const updated = await env.DB.prepare(
    'UPDATE registration_sequence SET last_number = last_number + 1 WHERE event_year = 2027 RETURNING last_number'
  ).first();

  let seq = Number(updated?.last_number);
  if (!Number.isInteger(seq) || seq <= 0) {
    const fallback = await env.DB.prepare(
      'SELECT last_number FROM registration_sequence WHERE event_year = 2027'
    ).first();
    seq = Number(fallback?.last_number) || 1;
  }
  return `CW2027-${String(seq).padStart(4, '0')}`;
}

export function formatProgramSelectionSummary(selectedDays, selectedItems) {
  const daySummaries = [];
  const itemSet = new Set(selectedItems || []);
  for (const d of selectedDays || []) {
    const day = DAY_BY_DATE.get(d);
    if (!day) continue;
    const picked = day.items
      .filter((it) => itemSet.has(it.id))
      .map((it) => it.title);
    daySummaries.push({
      date: d,
      weekday: day.weekday,
      dateLabel: day.dateLabel,
      dayTitle: day.title,
      items: picked
    });
  }
  return daySummaries;
}

export function serializeParticipantPublic(row) {
  const selectedDays = safeJsonArray(row.selected_days_json);
  const selectedItems = safeJsonArray(row.selected_items_json);
  return {
    registrationNumber: row.registration_number,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    salutation: row.salutation,
    academicTitle: row.academic_title,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    participationScope: row.participation_scope,
    selectedDays,
    selectedItems,
    programSummary: formatProgramSelectionSummary(selectedDays, selectedItems),
    arrivalDate: row.arrival_date,
    departureDate: row.departure_date,
    travelMode: row.travel_mode,
    carpoolInterest: Boolean(row.carpool_interest),
    bringsDog: row.brings_dog,
    dogCount: Number(row.dog_count) || 0,
    registrationStatus: row.registration_status,
    emailVerificationStatus: row.email_verification_status,
    emailVerifiedAt: row.email_verified_at,
    participantStatus: row.participant_status,
    waitlistReason: row.waitlist_reason,
    cancelledAt: row.cancelled_at,
    consentMedia: Boolean(row.consent_media),
    consentMediaAt: row.consent_media_at,
    consentNewsletter: Boolean(row.consent_newsletter),
    consentNewsletterAt: row.consent_newsletter_at,
    termsVersion: row.terms_version,
    privacyVersion: row.privacy_version,
    orgNotesVersion: row.org_notes_version
  };
}

export function serializeParticipantAdmin(row) {
  return {
    id: row.id,
    ...serializeParticipantPublic(row),
    verificationMailStatus: row.verification_mail_status,
    verificationMailSentAt: row.verification_mail_sent_at,
    confirmationMailStatus: row.confirmation_mail_status,
    confirmationMailSentAt: row.confirmation_mail_sent_at,
    reminderMailStatus: row.reminder_mail_status,
    reminderMailSentAt: row.reminder_mail_sent_at,
    lastMailError: row.last_mail_error,
    checkinStatus: row.checkin_status,
    checkedInAt: row.checked_in_at,
    internalNotes: row.internal_notes,
    termsAcceptedAt: row.terms_accepted_at,
    privacyAcknowledgedAt: row.privacy_acknowledged_at,
    orgNotesAcknowledgedAt: row.org_notes_acknowledged_at,
    consentMediaUpdatedAt: row.consent_media_updated_at,
    consentNewsletterUpdatedAt: row.consent_newsletter_updated_at,
    webhookStatus: row.webhook_status,
    webhookSentAt: row.webhook_sent_at,
    lastWebhookError: row.last_webhook_error
  };
}

export function safeJsonArray(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function resolveItemTitles(selectedItems) {
  return (selectedItems || [])
    .map((id) => {
      const m = BOOKABLE_ITEMS_BY_ID.get(id);
      return m ? `${m.dateLabel}: ${m.title}` : id;
    });
}

export async function promoteWaitlistCandidates(request, env, { sendMailFn, dispatchWebhookFn }) {
  if (String(env?.CW2027_WAITLIST_AUTOPROMOTE || 'true').toLowerCase() === 'false') {
    return [];
  }

  const candidatesRes = await env.DB.prepare(
    `SELECT * FROM registrations
     WHERE participant_status = 'warteliste'
       AND email_verification_status = 'verified'
     ORDER BY created_at ASC`
  ).all();

  const candidates = candidatesRes?.results || [];
  const promoted = [];

  for (const candidate of candidates) {
    const availability = await computeAvailability(env, candidate.id);
    const selectedDays = safeJsonArray(candidate.selected_days_json);
    const dogCount = Number(candidate.dog_count) || 0;
    const evaluation = evaluateWaitlistNeed(availability, selectedDays, dogCount);
    if (!evaluation.shouldWaitlist) {
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `UPDATE registrations
         SET participant_status = 'bestaetigt',
             registration_status = 'active',
             waitlist_reason = '',
             updated_at = ?
         WHERE id = ?`
      ).bind(nowIso, candidate.id).run();

      await logAudit(env, candidate.registration_number, 'system', 'waitlist_promoted', 'Automatisch von Warteliste nachgerückt');

      const updatedRow = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(candidate.id).first();
      if (updatedRow) {
        if (sendMailFn) {
          await sendMailFn(request, env, updatedRow, 'waitlist_promoted');
        }
        if (dispatchWebhookFn) {
          await dispatchWebhookFn(env, 'registration.promoted', updatedRow);
        }
        promoted.push(updatedRow.registration_number);
      }
    }
  }
  return promoted;
}

