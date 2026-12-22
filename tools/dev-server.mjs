#!/usr/bin/env node
/**
 * Lokaler Full-Stack-Vorschau-Server für Coexistence Walk 2027 (Statik aus _site/ + Cloudflare Pages Functions + lokale SQLite-D1-DB).
 * Aufruf: node tools/dev-server.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalD1Database } from './local-d1.mjs';
import { generateSecureToken, hashPasswordPbkdf2 } from '../functions/_lib/security.js';

import * as regConfigFn from '../functions/api/registration/config.js';
import * as regCreateFn from '../functions/api/registration/index.js';
import * as regVerifyFn from '../functions/api/registration/verify.js';
import * as regRequestLinkFn from '../functions/api/registration/request-link.js';
import * as regManageFn from '../functions/api/registration/manage.js';
import * as regCancelFn from '../functions/api/registration/cancel.js';
import * as adminSessionFn from '../functions/api/admin/session.js';
import * as adminListFn from '../functions/api/admin/registrations.js';
import * as adminSingleFn from '../functions/api/admin/registration.js';
import * as adminExportFn from '../functions/api/admin/export.js';
import * as adminNewsletterFn from '../functions/api/admin/newsletter.js';
import * as newsletterFn from '../functions/api/newsletter/index.js';
import * as newsletterActionFn from '../functions/api/newsletter/action.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SITE_DIR = path.join(ROOT, '_site');
const PORT = Number(process.env.PORT || 8765);
const DB_FILE = process.env.LOCAL_D1_PATH || path.join(ROOT, '.local-cw2027.sqlite');

const db = createLocalD1Database(DB_FILE);

let adminHash = process.env.ADMIN_PASSWORD_HASH || '';
if (!adminHash && process.env.ADMIN_DEV_PASSWORD) {
  adminHash = await hashPasswordPbkdf2(process.env.ADMIN_DEV_PASSWORD, generateSecureToken(16), 100000);
}

const env = {
  ...process.env,
  DB: db,
  ALLOW_LOCAL_DEV: 'true',
  PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL || `http://127.0.0.1:${PORT}`,
  SECURITY_SECRET: process.env.SECURITY_SECRET || generateSecureToken(32),
  ADMIN_PASSWORD_HASH: adminHash
};

const API_ROUTES = {
  'GET /api/registration/config': regConfigFn.onRequestGet,
  'POST /api/registration': regCreateFn.onRequestPost,
  'POST /api/registration/verify': regVerifyFn.onRequestPost,
  'POST /api/registration/request-link': regRequestLinkFn.onRequestPost,
  'GET /api/registration/manage': regManageFn.onRequestGet,
  'PATCH /api/registration/manage': regManageFn.onRequestPatch,
  'DELETE /api/registration/manage': regManageFn.onRequestDelete,
  'POST /api/registration/cancel': regCancelFn.onRequestPost,
  'GET /api/admin/session': adminSessionFn.onRequestGet,
  'POST /api/admin/session': adminSessionFn.onRequestPost,
  'DELETE /api/admin/session': adminSessionFn.onRequestDelete,
  'GET /api/admin/registrations': adminListFn.onRequestGet,
  'GET /api/admin/registration': adminSingleFn.onRequestGet,
  'PATCH /api/admin/registration': adminSingleFn.onRequestPatch,
  'POST /api/admin/registration': adminSingleFn.onRequestPost,
  'DELETE /api/admin/registration': adminSingleFn.onRequestDelete,
  'GET /api/admin/export': adminExportFn.onRequestGet,
  'GET /api/admin/newsletter': adminNewsletterFn.onRequestGet,
  'DELETE /api/admin/newsletter': adminNewsletterFn.onRequestDelete,
  'GET /api/newsletter': newsletterFn.onRequestGet,
  'POST /api/newsletter': newsletterFn.onRequestPost,
  'POST /api/newsletter/action': newsletterActionFn.onRequestPost
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

const server = http.createServer(async (req, res) => {
  const fullUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const routeKey = `${req.method} ${fullUrl.pathname}`;

  if (API_ROUTES[routeKey]) {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const bodyBuf = Buffer.concat(chunks);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) v.forEach((item) => headers.append(k, item));
      else if (v !== undefined) headers.set(k, v);
    }
    const webReq = new Request(fullUrl.toString(), {
      method: req.method,
      headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : bodyBuf
    });

    const webRes = await API_ROUTES[routeKey]({ request: webReq, env });
    res.statusCode = webRes.status;
    webRes.headers.forEach((v, k) => {
      if (k.toLowerCase() === 'set-cookie') return;
      res.setHeader(k, v);
    });
    const setCookies = typeof webRes.headers.getSetCookie === 'function' ? webRes.headers.getSetCookie() : [];
    if (setCookies.length) res.setHeader('Set-Cookie', setCookies);
    const outBuf = Buffer.from(await webRes.arrayBuffer());
    res.end(outBuf);
    return;
  }

  // Statische Auslieferung aus _site/ mit Clean-URL-Unterstützung wie Cloudflare Pages
  let relPath = decodeURIComponent(fullUrl.pathname);
  if (relPath === '/') relPath = '/index.html';
  let filePath = path.resolve(SITE_DIR, '.' + relPath);
  if (!filePath.startsWith(SITE_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  } else if (!fs.existsSync(filePath) && fs.existsSync(filePath + '.html')) {
    filePath = filePath + '.html';
  }

  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Nicht gefunden');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Lokaler Coexistence Walk 2027 Server aktiv auf http://127.0.0.1:${PORT}`);
  console.log(`- Anmeldeformular:       http://127.0.0.1:${PORT}/anmeldung-2027`);
  console.log(`- Teilnehmerverwaltung:  http://127.0.0.1:${PORT}/admin-teilnehmer-2027`);
  console.log(`- Lokale SQLite-D1-DB:   ${DB_FILE}`);
});

