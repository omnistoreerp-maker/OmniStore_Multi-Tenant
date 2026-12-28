#!/usr/bin/env node
'use strict';

// ============================================================================
// ASSIGN LEGACY RECORDS TO A TENANT (one-off, safe-by-default migration)
// ============================================================================
// Records created before tenant stamping existed carry no `tenantId`. With the
// current visibility rule such records are readable by EVERY tenant. This tool
// assigns them to ONE company so ENABLE_TENANT_HIDE_LEGACY can be switched on
// without hiding anyone's data.
//
//   # 1) inventory (read-only): which stores contain unstamped records?
//   node scripts/assign-legacy-tenant.js --tenant digitronics
//
//   # 2) dry-run for chosen stores (read-only)
//   node scripts/assign-legacy-tenant.js --tenant digitronics --stores sales,purchases
//
//   # 3) apply (STOP THE SERVER FIRST - it keeps an in-memory cache and would
//   #    overwrite the migrated files on its next write)
//   node scripts/assign-legacy-tenant.js --tenant digitronics --stores sales,purchases \
//        --apply --confirm-server-stopped
//
// Options:
//   --tenant <id>               REQUIRED. Must exist in companies.json and be active.
//   --stores a,b,c              Stores (JSON file names without .json) to migrate.
//   --data-dir <path>           Defaults to DIGITRONICS_DATA_DIR or backend/data.
//   --apply                     Actually write. Without it nothing is modified.
//   --confirm-server-stopped    Required together with --apply.
//
// SAFETY:
//   - dry-run by default; --apply additionally needs --confirm-server-stopped
//   - only records WITHOUT a tenantId are touched; existing tenantIds are never
//     overwritten, so re-running is a no-op (idempotent)
//   - every changed file is copied to <data-dir>/backups/legacy-tenant-<time>/
//     BEFORE it is rewritten, and rewritten atomically (temp file + rename)
//   - platform-global and identity stores are refused (see REFUSED)
//   - record contents are never printed, only counts
// ============================================================================

const fs = require('fs');
const path = require('path');

// Stores that must never be tenant-stamped by this tool: platform-global
// catalogs (mirrors BaseRepository GLOBAL_STORES), the company catalog itself,
// and the user store (users carry their own tenant membership).
const REFUSED = new Set(['products', 'apiKeys', 'errors', 'jobs', 'webhooks', 'companies', 'users']);
const STORE_NAME_RE = /^[A-Za-z0-9_-]+$/;

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { out[key] = next; i++; } else { out[key] = true; }
  }
  return out;
}

function fail(message, code) {
  console.error('ERROR: ' + message);
  process.exit(code || 2);
}

function isUnstamped(record) {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) return false;
  return record.tenantId === undefined || record.tenantId === null || record.tenantId === '';
}

// Count (and optionally stamp) unstamped objects in every array collection of a
// store document. Returns { changed, perCollection } and mutates `doc` only when
// `stamp` is a tenant id.
function processDocument(doc, stamp) {
  const perCollection = {};
  let changed = 0;
  const handle = (name, arr) => {
    let n = 0;
    for (let i = 0; i < arr.length; i++) {
      if (isUnstamped(arr[i])) {
        n++;
        if (stamp) arr[i] = Object.assign({}, arr[i], { tenantId: stamp });
      }
    }
    perCollection[name] = n;
    changed += n;
  };
  if (Array.isArray(doc)) {
    handle('(root)', doc);
  } else if (doc && typeof doc === 'object') {
    for (const key of Object.keys(doc)) {
      if (Array.isArray(doc[key])) handle(key, doc[key]);
    }
  }
  return { changed, perCollection };
}

function loadCompanies(dataDir) {
  const file = path.join(dataDir, 'companies.json');
  if (!fs.existsSync(file)) fail('companies.json not found in ' + dataDir);
  const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
  return Array.isArray(raw) ? raw : (raw && Array.isArray(raw.companies) ? raw.companies : []);
}

function listStores(dataDir) {
  return fs.readdirSync(dataDir)
    .filter(f => f.endsWith('.json'))
    .map(f => f.slice(0, -5))
    .filter(n => STORE_NAME_RE.test(n) && !REFUSED.has(n));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const dataDir = path.resolve(args['data-dir'] || process.env.DIGITRONICS_DATA_DIR || path.join(__dirname, '..', 'data'));
  const tenant = typeof args.tenant === 'string' ? args.tenant.trim() : '';
  const apply = args.apply === true;

  if (!fs.existsSync(dataDir) || !fs.statSync(dataDir).isDirectory()) fail('data directory not found: ' + dataDir);
  if (!tenant) fail('--tenant <companyId> is required');

  const company = loadCompanies(dataDir).find(c => c && String(c.id) === tenant);
  if (!company) fail('tenant "' + tenant + '" does not exist in companies.json');
  if (company.active === false) fail('tenant "' + tenant + '" is inactive');

  if (apply && args['confirm-server-stopped'] !== true) {
    fail('--apply requires --confirm-server-stopped (stop the server first: it caches the data files in memory)');
  }

  const requested = typeof args.stores === 'string'
    ? args.stores.split(',').map(s => s.trim()).filter(Boolean)
    : null;

  console.log('Data dir : ' + dataDir);
  console.log('Tenant   : ' + tenant);
  console.log('Mode     : ' + (apply ? 'APPLY' : 'DRY-RUN (nothing is modified)'));

  const stores = requested || listStores(dataDir);
  if (!requested) console.log('No --stores given: inventory only (apply is not possible without --stores).');
  if (!requested && apply) fail('--apply requires an explicit --stores list');

  let backupDir = null;
  let totalChanged = 0;
  for (const name of stores) {
    if (!STORE_NAME_RE.test(name)) fail('invalid store name: ' + name);
    if (REFUSED.has(name)) fail('store "' + name + '" is platform-global or an identity store and cannot be migrated');
    const file = path.join(dataDir, name + '.json');
    if (!fs.existsSync(file)) { console.log('  - ' + name + ': file not found (skipped)'); continue; }

    let doc;
    try { doc = JSON.parse(fs.readFileSync(file, 'utf-8')); } catch (err) {
      console.log('  - ' + name + ': not valid JSON (skipped)');
      continue;
    }

    const report = processDocument(doc, apply ? tenant : null);
    const detail = Object.keys(report.perCollection).filter(k => report.perCollection[k] > 0)
      .map(k => k + '=' + report.perCollection[k]).join(', ');
    console.log('  - ' + name + ': ' + report.changed + ' unstamped record(s)' + (detail ? ' [' + detail + ']' : ''));
    totalChanged += report.changed;

    if (apply && report.changed > 0) {
      if (!backupDir) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        backupDir = path.join(dataDir, 'backups', 'legacy-tenant-' + stamp);
        fs.mkdirSync(backupDir, { recursive: true });
      }
      fs.copyFileSync(file, path.join(backupDir, name + '.json'));
      const tmp = file + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify(doc, null, 2), 'utf-8');
      fs.renameSync(tmp, file);
    }
  }

  console.log('Total unstamped records ' + (apply ? 'assigned' : 'found') + ': ' + totalChanged);
  if (apply && backupDir) console.log('Backup of changed files: ' + backupDir);
  if (!apply && totalChanged > 0) console.log('Re-run with --apply --confirm-server-stopped (server stopped) to assign them.');
}

main();
