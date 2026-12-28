'use strict';

// ENABLE_TENANT_HIDE_LEGACY (opt-in): records without a tenantId stop being
// visible to every tenant. Default off keeps the legacy rule byte-for-byte.

const fs = require('fs');
const { makeTempDataDir, seed } = require('./helpers/testData');

const KEYS = ['DIGITRONICS_DATA_DIR', 'ENABLE_TENANT_FILTERING', 'ENABLE_TENANT_ENTITY_ISOLATION', 'ENABLE_TENANT_HIDE_LEGACY'];
const ORIGINAL = {};
KEYS.forEach(k => { ORIGINAL[k] = process.env[k]; });
const dirs = [];

const tenantA = { getCurrentTenant: () => ({ tenantId: 'A' }) };

function repo(hideLegacy, store) {
  store = store || 'customers';
  const dir = makeTempDataDir('hide-legacy');
  dirs.push(dir);
  seed(dir, store, { [store]: [
    { id: 'mine', tenantId: 'A' },
    { id: 'other', tenantId: 'B' },
    { id: 'legacy' }
  ] });
  process.env.DIGITRONICS_DATA_DIR = dir;
  process.env.ENABLE_TENANT_FILTERING = 'true';
  process.env.ENABLE_TENANT_ENTITY_ISOLATION = 'true';
  if (hideLegacy) process.env.ENABLE_TENANT_HIDE_LEGACY = 'true';
  else delete process.env.ENABLE_TENANT_HIDE_LEGACY;
  jest.resetModules();
  const BaseRepository = require('../repositories/BaseRepository');
  return new BaseRepository(store, tenantA);
}

afterAll(() => {
  KEYS.forEach(k => { if (ORIGINAL[k] === undefined) delete process.env[k]; else process.env[k] = ORIGINAL[k]; });
  for (const d of dirs) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} }
});

describe('ENABLE_TENANT_HIDE_LEGACY', () => {
  test('default (off): legacy record stays visible, other tenant hidden', () => {
    const r = repo(false);
    expect(r.read().customers.map(c => c.id)).toEqual(['mine', 'legacy']);
    expect(r.findEntity('customers', 'legacy')).not.toBeNull();
  });

  test('on: only the caller\'s own records are visible', () => {
    const r = repo(true);
    expect(r.read().customers.map(c => c.id)).toEqual(['mine']);
    expect(r.findEntity('customers', 'legacy')).toBeNull();
    expect(r.findEntity('customers', 'mine')).not.toBeNull();
    expect(r.findEntity('customers', 'other')).toBeNull();
  });

  test('on: the shared document on disk is not modified by reads', () => {
    const r = repo(true);
    r.read();
    const raw = r._readOnDisk();
    expect(raw.customers.map(c => c.id)).toEqual(['mine', 'other', 'legacy']);
  });

  test.each(['users', 'auditLog'])('on: identity/platform store %s is never hidden (no lock-out)', (store) => {
    const r = repo(true, store);
    expect(r.read()[store].map(c => c.id)).toEqual(['mine', 'legacy']);
    expect(r.findEntity(store, 'legacy')).not.toBeNull();
  });
});
