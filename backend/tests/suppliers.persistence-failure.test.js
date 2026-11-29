// Suppliers persistence failure regression tests.
// Verifies that update/delete surface persistence errors instead of success
// when the underlying storage write returns false or rejects.
// Two paths are covered:
//   - Tenant isolation path (ENABLE_TENANT_SUPPLIERS_ISOLATION=true) via
//     BaseRepository.updateAsync/deleteAsync -> storageAdapter.writeAsync
//   - Legacy path (isolation off) via _save() -> repository.writeAsync -> storageAdapter.writeAsync

'use strict';

const fs = require('fs');
const { makeTempDataDir, seed, readStore } = require('./helpers/testData');

const ORIGINAL_ENV = {
  ISO: process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION,
  ENT: process.env.ENABLE_TENANT_ENTITY_ISOLATION,
  DATA: process.env.DIGITRONICS_DATA_DIR,
};

function resetEnv() {
  for (const [key, origKey] of [
    ['ENABLE_TENANT_SUPPLIERS_ISOLATION', 'ISO'],
    ['ENABLE_TENANT_ENTITY_ISOLATION', 'ENT'],
    ['DIGITRONICS_DATA_DIR', 'DATA'],
  ]) {
    const orig = ORIGINAL_ENV[origKey];
    if (orig === undefined) delete process.env[key];
    else process.env[key] = orig;
  }
}

function freshModules(env) {
  jest.resetModules();
  process.env.DIGITRONICS_DATA_DIR = env.dataDir;
  if (env.iso !== undefined) process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION = env.iso;
  if (env.ent !== undefined) process.env.ENABLE_TENANT_ENTITY_ISOLATION = env.ent;
  const storageAdapter = require('../repositories/storageAdapter');
  const suppliersService = require('../services/suppliers.service');
  return { storageAdapter, suppliersService };
}

function seedSuppliers(dir) {
  seed(dir, 'suppliers', {
    suppliers: [
      { id: 'sup-a1', name: 'Supplier A-1', phone: '0100000001', tenantId: 'corp-a', balance: 100 },
    ],
  });
}

describe('Suppliers persistence failure — tenant isolation path', () => {
  let dir;
  let storageAdapter;
  let suppliersService;

  beforeEach(() => {
    dir = makeTempDataDir('suppliers-persist-iso');
    seedSuppliers(dir);

    const mods = freshModules({ dataDir: dir, iso: 'true', ent: 'false' });
    storageAdapter = mods.storageAdapter;
    suppliersService = mods.suppliersService;
  });

  afterEach(() => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    jest.restoreAllMocks();
    resetEnv();
  });

  test('updateAsync returns null → service update reports persistence failure', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockResolvedValue(false);
    const result = await suppliersService.update('sup-a1', { phone: '0111111111' }, { tenantId: 'corp-a' });
    expect(result.error).toBe('Failed to persist update');
    expect(result.supplier).toBeUndefined();
    // On-disk data unchanged since write was not persisted
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-a1').phone).toBe('0100000001');
  });

  test('deleteAsync returns false → service delete reports persistence failure', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockResolvedValue(false);
    const result = await suppliersService.delete('sup-a1', { tenantId: 'corp-a' });
    expect(result.error).toBe('Failed to persist deletion');
    expect(result.success).toBeUndefined();
    // On-disk data unchanged
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-a1')).toBeTruthy();
  });

  test('updateAsync rejects → service update throws (error surfaced)', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockRejectedValue(new Error('disk full'));
    await expect(
      suppliersService.update('sup-a1', { phone: '0111111111' }, { tenantId: 'corp-a' })
    ).rejects.toThrow('disk full');
  });

  test('deleteAsync rejects → service delete throws (error surfaced)', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockRejectedValue(new Error('disk full'));
    await expect(
      suppliersService.delete('sup-a1', { tenantId: 'corp-a' })
    ).rejects.toThrow('disk full');
  });

  test('invalid field type rejected before persistence, data unchanged', async () => {
    const before = JSON.stringify(readStore(dir, 'suppliers'));
    const result = await suppliersService.update('sup-a1', { phone: 12345 }, { tenantId: 'corp-a' });
    expect(result.error).toBe('phone must be a string');
    expect(result.supplier).toBeUndefined();
    expect(JSON.stringify(readStore(dir, 'suppliers'))).toBe(before);
  });

  test('successful update refreshes updatedAt to a fresh ISO timestamp', async () => {
    const before = readStore(dir, 'suppliers');
    const beforeSupplier = before.suppliers.find(s => s.id === 'sup-a1');
    const beforeUpdatedAt = beforeSupplier.updatedAt;

    const result = await suppliersService.update('sup-a1', { phone: '0111111111' }, { tenantId: 'corp-a' });
    expect(result.error).toBeUndefined();
    expect(result.supplier).toBeTruthy();
    expect(result.supplier.updatedAt).toBeTruthy();
    expect(result.supplier.updatedAt).not.toBe(beforeUpdatedAt);
    // ISO format check
    expect(new Date(result.supplier.updatedAt).toISOString()).toBe(result.supplier.updatedAt);

    const onDisk = readStore(dir, 'suppliers');
    const afterSupplier = onDisk.suppliers.find(s => s.id === 'sup-a1');
    expect(afterSupplier.phone).toBe('0111111111');
    expect(afterSupplier.updatedAt).toBe(result.supplier.updatedAt);
  });
});

describe('Suppliers persistence failure — legacy path (isolation off)', () => {
  let dir;
  let storageAdapter;
  let suppliersService;

  beforeEach(() => {
    dir = makeTempDataDir('suppliers-persist-legacy');
    seedSuppliers(dir);

    const mods = freshModules({ dataDir: dir, iso: 'false', ent: 'false' });
    storageAdapter = mods.storageAdapter;
    suppliersService = mods.suppliersService;
  });

  afterEach(() => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    jest.restoreAllMocks();
    resetEnv();
  });

  test('writeAsync returns false → legacy update returns persistence error, not success', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockResolvedValue(false);
    const result = await suppliersService.update('sup-a1', { phone: '0111111111' }, { tenantId: 'corp-a' });
    expect(result.error).toBe('Failed to persist update');
    expect(result.supplier).toBeUndefined();
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-a1').phone).toBe('0100000001');
  });

  test('invalid field type rejected before persistence, legacy data unchanged', async () => {
    const before = JSON.stringify(readStore(dir, 'suppliers'));
    const result = await suppliersService.update('sup-a1', { phone: 12345 }, { tenantId: 'corp-a' });
    expect(result.error).toBe('phone must be a string');
    expect(result.supplier).toBeUndefined();
    expect(JSON.stringify(readStore(dir, 'suppliers'))).toBe(before);
  });

  test('writeAsync returns false → legacy delete returns persistence error, not success', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockResolvedValue(false);
    const result = await suppliersService.delete('sup-a1', { tenantId: 'corp-a' });
    expect(result.error).toBe('Failed to persist deletion');
    expect(result.success).toBeUndefined();
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-a1')).toBeTruthy();
  });

  test('writeAsync rejects → legacy update surfaces error', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockRejectedValue(new Error('disk full'));
    await expect(
      suppliersService.update('sup-a1', { phone: '0111111111' }, { tenantId: 'corp-a' })
    ).rejects.toThrow('disk full');
  });

  test('writeAsync rejects → legacy delete surfaces error', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockRejectedValue(new Error('disk full'));
    await expect(
      suppliersService.delete('sup-a1', { tenantId: 'corp-a' })
    ).rejects.toThrow('disk full');
  });
});
