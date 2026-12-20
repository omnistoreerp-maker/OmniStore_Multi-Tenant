'use strict';

// scripts/assign-legacy-tenant.js - safe-by-default legacy record migration.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { makeTempDataDir, seed, readStore } = require('./helpers/testData');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'assign-legacy-tenant.js');
const dirs = [];

function setup() {
  const dir = makeTempDataDir('legacy-migrate');
  dirs.push(dir);
  seed(dir, 'companies', [
    { id: 'alpha', name: 'Alpha', active: true },
    { id: 'retired', name: 'Retired', active: false }
  ]);
  seed(dir, 'sales', { invoices: [
    { id: 'S1' },
    { id: 'S2', tenantId: 'beta' },
    { id: 'S3', tenantId: '' },
    { id: 'S4', tenantId: null }
  ] });
  seed(dir, 'suppliers', { suppliers: [{ id: 'P1' }], meta: { note: 'x' } });
  seed(dir, 'products', { products: [{ id: 'G1' }] });
  seed(dir, 'users', { users: [{ id: 'U1' }] });
  return dir;
}

function run(dir, args) {
  const res = spawnSync(process.execPath, [SCRIPT, '--data-dir', dir, ...args], { encoding: 'utf-8' });
  return { code: res.status, out: res.stdout + res.stderr };
}

afterAll(() => {
  for (const d of dirs) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} }
});

describe('assign-legacy-tenant', () => {
  test('requires --tenant', () => {
    const dir = setup();
    expect(run(dir, []).code).not.toBe(0);
  });

  test('refuses an unknown or inactive tenant', () => {
    const dir = setup();
    expect(run(dir, ['--tenant', 'ghost']).code).not.toBe(0);
    expect(run(dir, ['--tenant', 'retired']).code).not.toBe(0);
  });

  test('inventory mode (no --stores) reports counts and changes nothing', () => {
    const dir = setup();
    const before = fs.readFileSync(path.join(dir, 'sales.json'), 'utf-8');
    const res = run(dir, ['--tenant', 'alpha']);
    expect(res.code).toBe(0);
    expect(res.out).toMatch(/sales: 3 unstamped/);
    expect(res.out).not.toMatch(/products:|users:/);
    expect(fs.readFileSync(path.join(dir, 'sales.json'), 'utf-8')).toBe(before);
  });

  test('dry-run with --stores changes nothing', () => {
    const dir = setup();
    const before = fs.readFileSync(path.join(dir, 'sales.json'), 'utf-8');
    const res = run(dir, ['--tenant', 'alpha', '--stores', 'sales']);
    expect(res.code).toBe(0);
    expect(res.out).toMatch(/DRY-RUN/);
    expect(fs.readFileSync(path.join(dir, 'sales.json'), 'utf-8')).toBe(before);
    expect(fs.existsSync(path.join(dir, 'backups'))).toBe(false);
  });

  test('--apply without --confirm-server-stopped is refused and changes nothing', () => {
    const dir = setup();
    const before = fs.readFileSync(path.join(dir, 'sales.json'), 'utf-8');
    const res = run(dir, ['--tenant', 'alpha', '--stores', 'sales', '--apply']);
    expect(res.code).not.toBe(0);
    expect(fs.readFileSync(path.join(dir, 'sales.json'), 'utf-8')).toBe(before);
  });

  test('--apply needs an explicit --stores list', () => {
    const dir = setup();
    expect(run(dir, ['--tenant', 'alpha', '--apply', '--confirm-server-stopped']).code).not.toBe(0);
  });

  test('apply stamps only unstamped records, keeps existing owners, writes a backup', () => {
    const dir = setup();
    const original = fs.readFileSync(path.join(dir, 'sales.json'), 'utf-8');
    const res = run(dir, ['--tenant', 'alpha', '--stores', 'sales,suppliers', '--apply', '--confirm-server-stopped']);
    expect(res.code).toBe(0);

    const sales = readStore(dir, 'sales');
    expect(sales.invoices.map(r => r.tenantId)).toEqual(['alpha', 'beta', 'alpha', 'alpha']);
    expect(readStore(dir, 'suppliers').suppliers[0].tenantId).toBe('alpha');
    expect(readStore(dir, 'suppliers').meta).toEqual({ note: 'x' });

    const backupsRoot = path.join(dir, 'backups');
    const [snapshot] = fs.readdirSync(backupsRoot);
    expect(fs.readFileSync(path.join(backupsRoot, snapshot, 'sales.json'), 'utf-8')).toBe(original);
    expect(res.out).not.toMatch(/"id"|S1|P1/);
  });

  test('is idempotent: a second apply changes nothing and creates no new backup', () => {
    const dir = setup();
    const args = ['--tenant', 'alpha', '--stores', 'sales', '--apply', '--confirm-server-stopped'];
    expect(run(dir, args).code).toBe(0);
    const after = fs.readFileSync(path.join(dir, 'sales.json'), 'utf-8');
    const backupsBefore = fs.readdirSync(path.join(dir, 'backups')).length;
    const second = run(dir, args);
    expect(second.code).toBe(0);
    expect(second.out).toMatch(/Total unstamped records assigned: 0/);
    expect(fs.readFileSync(path.join(dir, 'sales.json'), 'utf-8')).toBe(after);
    expect(fs.readdirSync(path.join(dir, 'backups')).length).toBe(backupsBefore);
  });

  test.each(['products', 'users', 'companies', 'apiKeys'])('refuses protected store %s', (store) => {
    const dir = setup();
    const res = run(dir, ['--tenant', 'alpha', '--stores', store, '--apply', '--confirm-server-stopped']);
    expect(res.code).not.toBe(0);
  });

  test('rejects path-like store names', () => {
    const dir = setup();
    expect(run(dir, ['--tenant', 'alpha', '--stores', '../sales']).code).not.toBe(0);
  });
});
