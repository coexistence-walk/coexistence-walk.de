#!/usr/bin/env node
/**
 * Erzeugt einen sicheren PBKDF2-SHA256-Passwort-Hash für ADMIN_PASSWORD_HASH.
 * Aufruf: node tools/hash-admin-password.mjs "IhrSicheresPasswort"
 */
import { generateSecureToken, hashPasswordPbkdf2 } from '../functions/_lib/security.js';

const pwd = process.argv[2];
if (!pwd || pwd.length < 12) {
  console.error('Verwendung: node tools/hash-admin-password.mjs "<Mindestens12ZeichenPasswort>"');
  process.exit(1);
}

const salt = generateSecureToken(16);
const hash = await hashPasswordPbkdf2(pwd, salt, 100000);
console.log(hash);

