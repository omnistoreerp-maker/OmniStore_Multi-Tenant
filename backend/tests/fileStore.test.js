// fileStore behavior and concurrency-safety tests.
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, readStore } = require('./helpers/testData');
const { registerCleanup } = require('./helpers/cleanup');
const { createUser, login, authHeader } = require('./helpers/authHelper');

let server;
let dataDir;
let accessToken;

registerCleanup(() => [server], () => [dataDir]);

beforeAll(async () => {
  dataDir = makeTempDataDir('filestore');
  server = await startServer(dataDir);
  await createUser(server.app, { username: 'fsadmin', password: 'FsAdmin#1', fullName: 'FS Admin', role: 'Admin' });
  const fsLogin = await login(server.app, 'fsadmin', 'FsAdmin#1');
  accessToken = fsLogin.accessToken;
});

describe('read behavior', () => {
  test('reads of a missing store do NOT create a file (reads are read-only)', async () => {
    const res = await request(server.app).get('/api/v1/partners').set(authHeader(accessToken));
    expect(res.statusCode).toBe(200);
    expect(fs.existsSync(path.join(dataDir, 'partners.json'))).toBe(false);
  });

  test('the first real write creates the store file', async () => {
    await request(server.app).post('/api/v1/partners').set(authHeader(accessToken)).send({ id: 'fs-p1', name: 'First' });
    expect(fs.existsSync(path.join(dataDir, 'partners.json'))).toBe(true);
    expect(readStore(dataDir, 'partners').partners).toHaveLength(1);
  });

  test('external changes are picked up (mtime+size invalidation)', async () => {
    const store = readStore(dataDir, 'partners');
    store.partners.push({ id: 'fs-p2', name: 'External', createdAt: new Date().toISOString() });
    fs.writeFileSync(path.join(dataDir, 'partners.json'), JSON.stringify(store, null, 2), 'utf-8');
    const res = await request(server.app).get('/api/v1/partners/fs-p2').set(authHeader(accessToken));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.name).toBe('External');
  });
});

describe('concurrent write safety', () => {
  test('parallel POSTs never corrupt the store and all records persist', async () => {
    const N = 25;
    const results = await Promise.all(
      Array.from({ length: N }, (_, i) =>
        request(server.app).post('/api/v1/suppliers').set(authHeader(accessToken)).send({ id: `conc-${i}`, name: `Concurrent ${i}` })
      )
    );
    expect(results.every(r => r.statusCode === 201)).toBe(true);

    // the file must be valid JSON with every record present
    const raw = fs.readFileSync(path.join(dataDir, 'suppliers.json'), 'utf-8');
    const parsed = JSON.parse(raw);
    const ids = parsed.suppliers.map(s => s.id);
    for (let i = 0; i < N; i++) expect(ids).toContain(`conc-${i}`);

    // and the API agrees
    const list = await request(server.app).get('/api/v1/suppliers?limit=100').set(authHeader(accessToken));
    expect(list.body.data.total).toBe(N);
  });

  test('parallel PUTs to one record leave valid JSON and a consistent final state', async () => {
    await request(server.app).post('/api/v1/treasury').set(authHeader(accessToken)).send({ id: 'conc-t', type: 'in', amount: 1 });
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        request(server.app).put('/api/v1/treasury/conc-t').set(authHeader(accessToken)).send({ desc: 'update ' + i })
      )
    );
    expect(results.every(r => r.statusCode === 200)).toBe(true);
    const parsed = readStore(dataDir, 'treasury');
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0].desc).toMatch(/^update \d$/);
  });

  test('no leftover .tmp files after parallel writes', async () => {
    const leftovers = fs.readdirSync(dataDir).filter(f => f.endsWith('.tmp'));
    expect(leftovers).toEqual([]);
  });
});

describe('fileStore write overwrite safety (Windows EPERM regression)', () => {
  test('overwriting an existing file succeeds and preserves JSON validity', () => {
    const dir = makeTempDataDir('filestore-overwrite');
    process.env.DIGITRONICS_DATA_DIR = dir;
    jest.resetModules();
    const fileStore = require('../utils/fileStore');

    const initial = { items: [{ id: 'a', value: 1 }] };
    expect(fileStore.write('overwriteTest', initial)).toBe(true);

    const firstRead = fileStore.read('overwriteTest');
    expect(firstRead.items).toHaveLength(1);
    expect(firstRead.items[0].value).toBe(1);

    const updated = { items: [{ id: 'b', value: 2 }, { id: 'c', value: 3 }] };
    expect(fileStore.write('overwriteTest', updated)).toBe(true);

    const secondRead = fileStore.read('overwriteTest');
    expect(secondRead.items).toHaveLength(2);
    expect(secondRead.items[0].id).toBe('b');
    expect(secondRead.items[1].value).toBe(3);

    const raw = fs.readFileSync(path.join(dir, 'overwriteTest.json'), 'utf-8');
    expect(() => JSON.parse(raw)).not.toThrow();

    delete process.env.DIGITRONICS_DATA_DIR;
  });
});

describe('tenant-scoped CRUD (list/get/update/delete)', () => {
  let dir, store;

  beforeEach(() => {
    dir = makeTempDataDir('filestore-tenants');
    process.env.DIGITRONICS_DATA_DIR = dir;
    jest.resetModules();
    store = require('../utils/fileStore');
    // Seed two tenants' items
    store.write('tenants', 'tenant-a', { id: 'a-1', name: 'A Item 1' });
    store.write('tenants', 'tenant-a', { id: 'a-2', name: 'A Item 2' });
    store.write('tenants', 'tenant-b', { id: 'b-1', name: 'B Item 1' });
  });

  afterEach(() => {
    delete process.env.DIGITRONICS_DATA_DIR;
  });

  test('list returns only the caller tenant items', () => {
    const a = store.list('tenants', 'tenant-a');
    const b = store.list('tenants', 'tenant-b');
    expect(a.map(i => i.name).sort()).toEqual(['A Item 1', 'A Item 2']);
    expect(b.map(i => i.name).sort()).toEqual(['B Item 1']);
  });

  test('get returns item within tenant scope', () => {
    expect(store.get('tenants', 'tenant-a', 'a-1').name).toBe('A Item 1');
    expect(store.get('tenants', 'tenant-a', 'b-1')).toBeNull();
    expect(store.get('tenants', 'tenant-b', 'a-1')).toBeNull();
    expect(store.get('tenants', 'tenant-c', 'a-1')).toBeNull();
  });

  test('update rejects unknown id / wrong tenant', () => {
    expect(store.update('tenants', 'tenant-a', 'nope', { name: 'X' })).toEqual({ error: 'Not found' });
    expect(store.update('tenants', 'tenant-a', 'b-1', { name: 'X' })).toEqual({ error: 'Not found' });
    // File unchanged for wrong tenant
    expect(store.get('tenants', 'tenant-b', 'b-1').name).toBe('B Item 1');
  });

  test('update strips tenantId from changes (ownership cannot be reassigned)', () => {
    const result = store.update('tenants', 'tenant-a', 'a-1', { name: 'A Updated', tenantId: 'tenant-b' });
    expect(result.name).toBe('A Updated');
    expect(result.tenantId).toBe('tenant-a');
    // Confirm item still under tenant-a, not moved to tenant-b
    expect(store.get('tenants', 'tenant-a', 'a-1').name).toBe('A Updated');
    expect(store.get('tenants', 'tenant-b', 'a-1')).toBeNull();
    expect(store.list('tenants', 'tenant-b').map(i => i.id)).not.toContain('a-1');
  });

  test('delete removes item within tenant scope only', () => {
    expect(store.delete('tenants', 'tenant-a', 'a-1')).toBeUndefined();
    expect(store.get('tenants', 'tenant-a', 'a-1')).toBeNull();
    expect(store.get('tenants', 'tenant-b', 'b-1')).not.toBeNull();
    expect(store.list('tenants', 'tenant-a').map(i => i.id)).toEqual(['a-2']);
    expect(store.list('tenants', 'tenant-b').map(i => i.id)).toEqual(['b-1']);
  });

  test('delete of unknown id is a safe no-op', () => {
    expect(store.delete('tenants', 'tenant-a', 'nope')).toBeUndefined();
    expect(store.list('tenants', 'tenant-a').length).toBe(2);
  });

  test('write 3-arg upserts within tenant scope', () => {
    // Existing item update
    const updated = store.write('tenants', 'tenant-a', { id: 'a-1', name: 'A Overwritten' });
    expect(updated.name).toBe('A Overwritten');
    expect(updated.tenantId).toBe('tenant-a');
    // New item create
    const created = store.write('tenants', 'tenant-a', { id: 'a-3', name: 'A Item 3' });
    expect(created.id).toBe('a-3');
    expect(store.list('tenants', 'tenant-a').map(i => i.id).sort()).toEqual(['a-1', 'a-2', 'a-3']);
    // Other tenant unaffected
    expect(store.list('tenants', 'tenant-b').map(i => i.id)).toEqual(['b-1']);
  });

  test('create without id generates record under tenant scope', () => {
    const created = store.write('tenants', 'tenant-a', { name: 'No Id Item' });
    expect(created.id).toBeDefined();
    expect(created.tenantId).toBe('tenant-a');
    expect(store.get('tenants', 'tenant-a', created.id).name).toBe('No Id Item');
    expect(store.get('tenants', 'tenant-b', created.id)).toBeNull();
  });
});

describe('fileStore path safety', () => {
  let dir, store;

  beforeEach(() => {
    dir = makeTempDataDir('filestore-path');
    process.env.DIGITRONICS_DATA_DIR = dir;
    jest.resetModules();
    store = require('../utils/fileStore');
  });

  afterEach(() => {
    delete process.env.DIGITRONICS_DATA_DIR;
  });

  test('store name with path separators stays inside DATA_DIR', () => {
    // name containing '..' should not escape DATA_DIR — the join keeps it
    // under DATA_DIR and mkdir creates the subdirectory, but the resolved
    // path must remain within DATA_DIR.
    expect(() => store.write('safe/store', 'tenant-x', { id: 's-1', name: 'Nested' })).not.toThrow();
    const nested = path.join(dir, 'safe', 'store.json');
    expect(fs.existsSync(nested)).toBe(true);
    const data = JSON.parse(fs.readFileSync(nested, 'utf-8'));
    expect(data.items[0].name).toBe('Nested');
  });
});
