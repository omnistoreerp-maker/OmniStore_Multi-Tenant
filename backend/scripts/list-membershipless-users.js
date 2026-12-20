#!/usr/bin/env node
'use strict';

// ============================================================================
// LIST ACCOUNTS WITHOUT A TENANT MEMBERSHIP (read-only)
// ============================================================================
// Run this BEFORE enabling ENABLE_TENANT_MEMBERSHIP_REQUIRED=true.
//
// Accounts with an empty `tenantIds` can currently enter ANY active company with
// their global role. With ENABLE_TENANT_MEMBERSHIP_REQUIRED=true only active
// platform operators (MASTER_OWNER / PLATFORM_ADMIN) keep that ability
// (audited as TENANT_BREAK_GLASS_LOGIN); every other account is refused with
// 403 until it is given a membership.
//
//   node scripts/list-membershipless-users.js [--data-dir <path>]
//
// Read-only. Prints username, role, status and the verdict only - never
// password hashes or any other field. Exit code: 0 = nobody would be locked
// out, 3 = at least one account would be denied (review the list first).
// ============================================================================

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const i = args.indexOf('--data-dir');
const dataDir = path.resolve((i >= 0 && args[i + 1]) || process.env.DIGITRONICS_DATA_DIR || path.join(__dirname, '..', 'data'));

function readJson(name, fallback) {
  const file = path.join(dataDir, name + '.json');
  if (!fs.existsSync(file)) return fallback;
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch (_) { return fallback; }
}

const ALLOWED_PLATFORM_ROLES = new Set(['MASTER_OWNER', 'PLATFORM_ADMIN']);
const usersDoc = readJson('users', { users: [] });
const users = Array.isArray(usersDoc) ? usersDoc : (usersDoc.users || []);
const adminsDoc = readJson('platformAdmins', { admins: [] });
const admins = (Array.isArray(adminsDoc) ? adminsDoc : (adminsDoc.admins || []))
  .filter(a => a && String(a.status || 'active').toLowerCase() !== 'disabled');
const roleByName = new Map(admins.map(a => [String(a.username || '').trim().toLowerCase(), String(a.platformRole || '').toUpperCase()]));
// PLATFORM_ADMINS seeds MASTER_OWNER entries on first read when the store is empty.
if (admins.length === 0 && process.env.PLATFORM_ADMINS) {
  process.env.PLATFORM_ADMINS.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
    .forEach(n => roleByName.set(n, 'MASTER_OWNER'));
}

function hasMembership(u) {
  return Array.isArray(u.tenantIds) && u.tenantIds.some(t => t !== undefined && t !== null && String(t).trim() !== '');
}

console.log('Data dir: ' + dataDir);
console.log('Users: ' + users.length);

let denied = 0;
let breakGlass = 0;
let members = 0;
const rows = [];
for (const u of users) {
  if (!u || typeof u !== 'object') continue;
  if (hasMembership(u)) { members++; continue; }
  const platformRole = roleByName.get(String(u.username || '').trim().toLowerCase());
  const ok = ALLOWED_PLATFORM_ROLES.has(platformRole);
  if (ok) breakGlass++; else denied++;
  rows.push({ username: u.username, role: u.role, status: u.status || 'active', platformRole: platformRole || '-', verdict: ok ? 'ALLOWED (break-glass, audited)' : 'WOULD BE DENIED (403)' });
}

console.log('With membership: ' + members);
console.log('Without membership: ' + rows.length + '  (break-glass: ' + breakGlass + ', would be denied: ' + denied + ')');
for (const r of rows) {
  console.log('  - ' + r.username + ' | role=' + r.role + ' | status=' + r.status + ' | platformRole=' + r.platformRole + ' | ' + r.verdict);
}
if (denied > 0) {
  console.log('\nBefore enabling ENABLE_TENANT_MEMBERSHIP_REQUIRED give each denied account a membership (tenantIds) for the company it should use,');
  console.log('or disable it if it is unused. Disabled accounts cannot log in anyway.');
  process.exit(3);
}
console.log('\nNo account would be locked out.');
