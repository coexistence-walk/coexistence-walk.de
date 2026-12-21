const PROD_ORIGINS = new Set([
  'https://www.coexistence-walk.de',
  'https://coexistence-walk.de'
]);

const encoder = new TextEncoder();

export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    out[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return out;
}

export function generateSecureToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function sha256Hex(input) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(String(input)));
  return bytesToHex(new Uint8Array(digest));
}

export async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(String(message)));
  return bytesToHex(new Uint8Array(sig));
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const len = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < len; i++) {
    diff |= (aBytes[i] || 0) ^ (bBytes[i] || 0);
  }
  return diff === 0;
}

export function jsonResponse(body, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Pragma': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  });
  for (const [k, v] of Object.entries(extraHeaders)) {
    if (Array.isArray(v)) {
      for (const item of v) headers.append(k, item);
    } else if (v !== undefined && v !== null) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export function isLocalDevAllowed(env) {
  return String(env?.ALLOW_LOCAL_DEV || '').toLowerCase() === 'true';
}

export function isAllowedOrigin(originStr, env) {
  if (!originStr) return false;
  if (PROD_ORIGINS.has(originStr)) return true;
  if (env?.PUBLIC_BASE_URL) {
    try {
      if (new URL(env.PUBLIC_BASE_URL).origin === originStr) return true;
    } catch {
      // ignore invalid PUBLIC_BASE_URL
    }
  }
  if (isLocalDevAllowed(env)) {
    try {
      const u = new URL(originStr);
      if ((u.hostname === '127.0.0.1' || u.hostname === 'localhost') && (u.protocol === 'http:' || u.protocol === 'https:')) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function getPublicBaseUrl(request, env) {
  if (env?.PUBLIC_BASE_URL) {
    try {
      const u = new URL(env.PUBLIC_BASE_URL);
      return u.origin;
    } catch {
      // fall through
    }
  }
  const reqOrigin = new URL(request.url).origin;
  if (isAllowedOrigin(reqOrigin, env)) return reqOrigin;
  return 'https://www.coexistence-walk.de';
}

export function parseCookies(request) {
  const raw = request.headers.get('Cookie') || '';
  const out = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function getSecuritySecret(env) {
  const secret = env?.SECURITY_SECRET || env?.ADMIN_PASSWORD_HASH || '';
  if (secret && secret.length >= 24) return secret;
  if (isLocalDevAllowed(env)) return 'local-dev-only-cw2027-fallback-secret-key';
  return '';
}

function isSecureRequest(request) {
  return new URL(request.url).protocol === 'https:';
}

export async function issueCsrfToken(request, env) {
  const secret = getSecuritySecret(env);
  if (!secret) {
    return { ok: false, error: 'SECURITY_SECRET ist serverseitig nicht konfiguriert.' };
  }
  const ts = Math.floor(Date.now() / 1000);
  const nonce = generateSecureToken(16);
  const payload = `${ts}.${nonce}`;
  const sig = await hmacSha256Hex(secret, `csrf:${payload}`);
  const token = `${payload}.${sig}`;
  const secure = isSecureRequest(request);
  const cookieName = secure ? '__Host-cw_csrf' : 'cw_csrf';
  const cookie = `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${secure ? '; Secure' : ''}`;
  return { ok: true, token, cookie };
}

export async function verifyCsrfRequest(request, env) {
  const reqUrl = new URL(request.url);
  if (!isAllowedOrigin(reqUrl.origin, env)) {
    return { ok: false, status: 403, message: 'Ungültige Ziel-Domain.' };
  }
  const secFetchSite = request.headers.get('Sec-Fetch-Site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return { ok: false, status: 403, message: 'Cross-Site-Anfrage wurde aus Sicherheitsgründen abgelehnt.' };
  }
  const originHeader = request.headers.get('Origin');
  const refererHeader = request.headers.get('Referer');
  let sourceOrigin = originHeader || '';
  if (!sourceOrigin && refererHeader) {
    try {
      sourceOrigin = new URL(refererHeader).origin;
    } catch {
      sourceOrigin = '';
    }
  }
  if (!isAllowedOrigin(sourceOrigin, env)) {
    return { ok: false, status: 403, message: 'Herkunftsprüfung (Origin) fehlgeschlagen.' };
  }
  if (request.headers.get('X-Requested-With') !== 'CW2027') {
    return { ok: false, status: 403, message: 'Sicherheitsheader fehlt.' };
  }

  const secret = getSecuritySecret(env);
  if (!secret) {
    return { ok: false, status: 503, message: 'Sicherheitskonfiguration (SECURITY_SECRET) fehlt.' };
  }

  const headerToken = request.headers.get('X-CSRF-Token') || '';
  const cookies = parseCookies(request);
  const cookieToken = cookies['__Host-cw_csrf'] || cookies['cw_csrf'] || '';
  if (!headerToken || !cookieToken || !timingSafeEqualStr(headerToken, cookieToken)) {
    return { ok: false, status: 403, message: 'Sitzungsprüfung (CSRF) abgelaufen oder ungültig. Bitte lade die Seite neu.' };
  }

  const parts = headerToken.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 403, message: 'Ungültiges CSRF-Token.' };
  }
  const [tsStr, nonce, sig] = parts;
  const ts = Number(tsStr);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(ts) || !/^[0-9a-f]{32}$/.test(nonce) || now - ts > 43200 || ts > now + 60) {
    return { ok: false, status: 403, message: 'Sitzungsprüfung (CSRF) ist abgelaufen. Bitte lade die Seite neu.' };
  }
  const expectedSig = await hmacSha256Hex(secret, `csrf:${tsStr}.${nonce}`);
  if (!timingSafeEqualStr(sig, expectedSig)) {
    return { ok: false, status: 403, message: 'CSRF-Signatur ungültig.' };
  }
  return { ok: true };
}

export async function checkRateLimit(request, env, bucketPrefix, maxHits, windowSeconds) {
  if (!env?.DB) return { allowed: true, retryAfterSeconds: 0 };
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim() ||
    'local';
  const secret = getSecuritySecret(env) || 'cw2027-ratelimit';
  const daySlot = new Date().toISOString().slice(0, 10);
  const bucketKey = await sha256Hex(`rl:${secret}:${daySlot}:${bucketPrefix}:${ip}`);
  const nowSec = Math.floor(Date.now() / 1000);

  try {
    // Abgelaufene Einträge gelegentlich bereinigen
    await env.DB.prepare('DELETE FROM rate_limits WHERE reset_at < ?').bind(nowSec).run();

    const existing = await env.DB.prepare(
      'SELECT hit_count, reset_at FROM rate_limits WHERE bucket_key = ?'
    ).bind(bucketKey).first();

    if (!existing || Number(existing.reset_at) <= nowSec) {
      await env.DB.prepare(
        'INSERT OR REPLACE INTO rate_limits (bucket_key, hit_count, reset_at) VALUES (?, 1, ?)'
      ).bind(bucketKey, nowSec + windowSeconds).run();
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const nextCount = Number(existing.hit_count) + 1;
    if (nextCount > maxHits) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Number(existing.reset_at) - nowSec)
      };
    }

    await env.DB.prepare(
      'UPDATE rate_limits SET hit_count = ? WHERE bucket_key = ?'
    ).bind(nextCount, bucketKey).run();
    return { allowed: true, retryAfterSeconds: 0 };
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

export async function verifyTurnstile(request, env, token) {
  const secretKey = (env?.TURNSTILE_SECRET_KEY || '').trim();
  if (!secretKey) {
    return {
      ok: false,
      status: 503,
      unconfigured: true,
      message: 'Der Spam-Schutz (Cloudflare Turnstile) ist serverseitig noch nicht konfiguriert.'
    };
  }
  if (!token || typeof token !== 'string' || token.trim().length < 8 || token.length > 4096) {
    return {
      ok: false,
      status: 400,
      message: 'Bitte bestätige die Sicherheitsprüfung (Spam-Schutz), bevor du das Formular absendest.'
    };
  }

  const verifyUrl = env?.TURNSTILE_VERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
  const form = new URLSearchParams();
  form.set('secret', secretKey);
  form.set('response', token.trim());
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) form.set('remoteip', ip);

  try {
    const res = await fetch(verifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        message: 'Die Sicherheitsprüfung konnte vorübergehend nicht erreicht werden. Bitte versuche es erneut.'
      };
    }
    const data = await res.json();
    if (!data || data.success !== true) {
      return {
        ok: false,
        status: 400,
        message: 'Die Sicherheitsprüfung (Turnstile) war nicht erfolgreich oder ist abgelaufen. Bitte wiederhole die Prüfung.'
      };
    }
    if (data.hostname && !isLocalDevAllowed(env)) {
      const allowedHosts = new Set(['coexistence-walk.de', 'www.coexistence-walk.de']);
      if (env?.PUBLIC_BASE_URL) {
        try {
          allowedHosts.add(new URL(env.PUBLIC_BASE_URL).hostname);
        } catch {
          // ignore
        }
      }
      if (!allowedHosts.has(data.hostname)) {
        return {
          ok: false,
          status: 400,
          message: 'Sicherheitsprüfung gehört nicht zu dieser Domain.'
        };
      }
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      status: 502,
      message: 'Zeitüberschreitung bei der Sicherheitsprüfung. Bitte versuche es erneut.'
    };
  }
}

export async function hashPasswordPbkdf2(password, saltHex, iterations = 100000) {
  const saltBytes = hexToBytes(saltHex);
  if (!saltBytes || saltBytes.length < 16) {
    throw new Error('Salt muss mindestens 16 Byte Hex umfassen.');
  }
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256'
    },
    baseKey,
    256
  );
  return `pbkdf2_sha256$${iterations}$${saltHex.toLowerCase()}$${bytesToHex(new Uint8Array(bits))}`;
}

export async function verifyAdminPassword(password, storedHash) {
  if (typeof password !== 'string' || password.length === 0 || password.length > 256) return false;
  if (typeof storedHash !== 'string' || !storedHash.startsWith('pbkdf2_sha256$')) return false;
  const parts = storedHash.trim().split('$');
  if (parts.length !== 4) return false;
  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3].toLowerCase();
  if (!Number.isInteger(iterations) || iterations < 50000 || iterations > 600000) return false;
  if (!hexToBytes(saltHex) || !/^[0-9a-f]{64}$/.test(expectedHex)) return false;
  const computed = await hashPasswordPbkdf2(password, saltHex, iterations);
  const computedHex = computed.split('$')[3];
  return timingSafeEqualStr(computedHex, expectedHex);
}

export async function createAdminSession(request, env) {
  const rawToken = generateSecureToken(32);
  const sessionHash = await sha256Hex(`admin_sess:${rawToken}`);
  const now = new Date();
  const expires = new Date(now.getTime() + 8 * 3600 * 1000);
  await env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').bind(now.toISOString()).run();
  await env.DB.prepare(
    'INSERT INTO admin_sessions (session_hash, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?)'
  ).bind(sessionHash, now.toISOString(), expires.toISOString(), now.toISOString()).run();

  const secure = isSecureRequest(request);
  const cookieName = secure ? '__Host-cw_admin' : 'cw_admin';
  const cookie = `${cookieName}=${rawToken}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${secure ? '; Secure' : ''}`;
  return { cookie, expiresAt: expires.toISOString() };
}

export async function requireAdminSession(request, env) {
  if (!env?.DB) return { ok: false, status: 503, message: 'Datenbank (DB) nicht verbunden.' };
  const cookies = parseCookies(request);
  const rawToken = cookies['__Host-cw_admin'] || cookies['cw_admin'] || '';
  if (!/^[0-9a-f]{64}$/.test(rawToken)) {
    return { ok: false, status: 401, message: 'Nicht angemeldet.' };
  }
  const sessionHash = await sha256Hex(`admin_sess:${rawToken}`);
  const nowIso = new Date().toISOString();
  const row = await env.DB.prepare(
    'SELECT session_hash, expires_at FROM admin_sessions WHERE session_hash = ?'
  ).bind(sessionHash).first();

  if (!row || String(row.expires_at) <= nowIso) {
    if (row) {
      await env.DB.prepare('DELETE FROM admin_sessions WHERE session_hash = ?').bind(sessionHash).run();
    }
    return { ok: false, status: 401, message: 'Sitzung abgelaufen. Bitte neu anmelden.' };
  }

  await env.DB.prepare(
    'UPDATE admin_sessions SET last_seen_at = ? WHERE session_hash = ?'
  ).bind(nowIso, sessionHash).run();

  return { ok: true, sessionHash };
}

export async function destroyAdminSession(request, env) {
  const cookies = parseCookies(request);
  const rawToken = cookies['__Host-cw_admin'] || cookies['cw_admin'] || '';
  if (/^[0-9a-f]{64}$/.test(rawToken) && env?.DB) {
    const sessionHash = await sha256Hex(`admin_sess:${rawToken}`);
    await env.DB.prepare('DELETE FROM admin_sessions WHERE session_hash = ?').bind(sessionHash).run();
  }
  const secure = isSecureRequest(request);
  const cookieName = secure ? '__Host-cw_admin' : 'cw_admin';
  return `${cookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`;
}

