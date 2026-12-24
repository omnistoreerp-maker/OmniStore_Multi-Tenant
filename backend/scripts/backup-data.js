#!/usr/bin/env node
'use strict';

// Backup / verify / restore of the data directory (JSON stores, token store).
//
//   node scripts/backup-data.js backup  --out /safe/place [--keep 14]
//   node scripts/backup-data.js verify  --from /safe/place/backup-<time>
//   node scripts/backup-data.js restore --from /safe/place/backup-<time>                      (dry-run)
//   node scripts/backup-data.js restore --from ... --apply --confirm-server-stopped
//
// --data-dir defaults to DIGITRONICS_DATA_DIR or backend/data.
// A backup contains password hashes and customer data: it is written with
// owner-only permissions and must be stored somewhere private, off this server.
// SQLite files are copied with the SQLite backup API (safe while running).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MANIFEST = 'manifest.json';
const SKIP_DIRS = new Set(['backups']);

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { out[a.slice(2)] = next; i++; } else out[a.slice(2)] = true;
  }
  return out;
}
function fail(msg) { console.error('ERROR: ' + msg); process.exit(2); }
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const inside = (child, parent) => { const r = path.relative(parent, child); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

function listFiles(root, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const p = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!(rel === '' && SKIP_DIRS.has(e.name))) out.push(...listFiles(root, p)); }
    else if (e.isFile() && !/\.tmp(-\d+)?$|\.sqlite-(wal|shm|journal)$/.test(e.name)) out.push(p);
  }
  return out;
}

async function copyOne(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
  if (/\.(sqlite|db)$/.test(src)) {
    const Database = require('better-sqlite3');
    const db = new Database(src, { readonly: true });
    try { await db.backup(dest); } finally { db.close(); }
  } else {
    fs.copyFileSync(src, dest);
  }
  fs.chmodSync(dest, 0o600);
}

async function backup(dataDir, args) {
  if (typeof args.out !== 'string') fail('--out <directory> is required');
  const outRoot = path.resolve(args.out);
  if (inside(outRoot, dataDir)) fail('--out must be outside the data directory');
  const name = 'backup-' + new Date().toISOString().replace(/[:.]/g, '-');
  const partial = path.join(outRoot, name + '.partial');
  fs.mkdirSync(partial, { recursive: true, mode: 0o700 });
  const files = [];
  for (const rel of listFiles(dataDir)) {
    const dest = path.join(partial, 'data', rel);
    await copyOne(path.join(dataDir, rel), dest);
    if (rel.endsWith('.json')) {
      try { JSON.parse(fs.readFileSync(dest, 'utf-8')); } catch (_) { fail('not valid JSON, backup aborted: ' + rel); }
    }
    files.push({ path: rel, size: fs.statSync(dest).size, sha256: sha256(dest) });
  }
  if (files.length === 0) fail('nothing to back up in ' + dataDir);
  fs.writeFileSync(path.join(partial, MANIFEST), JSON.stringify({ createdAt: new Date().toISOString(), files }, null, 2), { mode: 0o600 });
  const final = path.join(outRoot, name);
  fs.renameSync(partial, final);
  console.log('Backup written: ' + final + ' (' + files.length + ' files)');

  const keep = parseInt(args.keep, 10);
  if (keep > 0) {
    const all = fs.readdirSync(outRoot).filter(n => /^backup-\d{4}-[\dTZ-]+$/.test(n)).sort();
    for (const old of all.slice(0, Math.max(0, all.length - keep))) {
      fs.rmSync(path.join(outRoot, old), { recursive: true, force: true });
      console.log('Removed old backup: ' + old);
    }
  }
}

function verify(from) {
  const manifestFile = path.join(from, MANIFEST);
  if (!fs.existsSync(manifestFile)) fail('no manifest in ' + from);
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf-8'));
  const root = path.join(from, 'data');
  for (const f of manifest.files) {
    const file = path.resolve(root, f.path);
    if (!inside(file, root) || file === root) fail('unsafe path in manifest: ' + f.path);
    if (!fs.existsSync(file)) fail('missing file: ' + f.path);
    if (sha256(file) !== f.sha256) fail('checksum mismatch: ' + f.path);
  }
  return manifest;
}

async function restore(dataDir, from, args) {
  const manifest = verify(from);
  const apply = args.apply === true;
  if (apply && args['confirm-server-stopped'] !== true) fail('--apply requires --confirm-server-stopped');
  console.log((apply ? 'RESTORE ' : 'DRY-RUN ') + manifest.files.length + ' files from ' + manifest.createdAt + ' into ' + dataDir);
  if (!apply) { manifest.files.forEach(f => console.log('  would restore ' + f.path)); return; }

  fs.mkdirSync(dataDir, { recursive: true });
  const existing = listFiles(dataDir);
  if (existing.length) {
    const safety = path.join(dataDir, 'backups', 'pre-restore-' + new Date().toISOString().replace(/[:.]/g, '-'));
    for (const rel of existing) await copyOne(path.join(dataDir, rel), path.join(safety, rel));
    console.log('Current data saved to ' + safety);
  }
  for (const f of manifest.files) {
    const dest = path.join(dataDir, f.path);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const tmp = dest + '.tmp-' + process.pid;
    fs.copyFileSync(path.join(from, 'data', f.path), tmp);
    if (/\.(sqlite|db)$/.test(dest)) for (const s of ['-wal', '-shm', '-journal']) fs.rmSync(dest + s, { force: true });
    fs.renameSync(tmp, dest);
  }
  const extra = existing.filter(r => !manifest.files.some(f => f.path === r));
  if (extra.length) console.log('Left in place (not in the backup): ' + extra.join(', '));
  console.log('Restore complete.');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  const dataDir = path.resolve(args['data-dir'] || process.env.DIGITRONICS_DATA_DIR || path.join(__dirname, '..', 'data'));
  if (cmd === 'backup') {
    if (!fs.existsSync(dataDir)) fail('data directory not found: ' + dataDir);
    return backup(dataDir, args);
  }
  if (typeof args.from !== 'string') fail('usage: backup-data.js backup --out DIR | verify --from DIR | restore --from DIR [--apply --confirm-server-stopped]');
  const from = path.resolve(args.from);
  if (cmd === 'verify') { const m = verify(from); console.log('OK: ' + m.files.length + ' files verified'); return; }
  if (cmd === 'restore') return restore(dataDir, from, args);
  fail('unknown command: ' + cmd);
}

main().catch(err => fail(err.message));
