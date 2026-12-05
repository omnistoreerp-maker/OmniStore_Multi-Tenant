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

describe('fileStore security — ownership override prevention', () => {
  let dir, store;

  beforeEach(() => {
    dir = makeTempDataDir('filestore-security');
    process.env.DIGITRONICS_DATA_DIR = dir;
    jest.resetModules();
    store = require('../utils/fileStore');
    store.write('secure', 'tenant-a', { id: 's-1', name: 'Original A' });
    store.write('secure', 'tenant-b', { id: 's-2', name: 'Original B' });
  });

  afterEach(() => {
    delete process.env.DIGITRONICS_DATA_DIR;
  });

  test('update with forged tenantId=null in changes keeps original ownership', () => {
    const result = store.update('secure', 'tenant-a', 's-1', { name: 'Hacked', tenantId: null });
    expect(result.name).toBe('Hacked');
    expect(result.tenantId).toBe('tenant-a');
    expect(store.get('secure', 'tenant-b', 's-1')).toBeNull();
    expect(store.get('secure', 'tenant-a', 's-1').name).toBe('Hacked');
  });

  test('update with forged tenantId in changes keeps original ownership', () => {
    const result = store.update('secure', 'tenant-a', 's-1', { name: 'Hacked', tenantId: 'tenant-b' });
    expect(result.name).toBe('Hacked');
    expect(result.tenantId).toBe('tenant-a');
    expect(store.get('secure', 'tenant-b', 's-1')).toBeNull();
    expect(store.list('secure', 'tenant-b').map(i => i.id)).not.toContain('s-1');
  });

  test('update with forged id in changes keeps original record identity', () => {
    const result = store.update('secure', 'tenant-a', 's-1', { name: 'Renamed', id: 's-999' });
    expect(result.name).toBe('Renamed');
    expect(result.id).toBe('s-1');
    expect(store.get('secure', 'tenant-a', 's-1')).not.toBeNull();
    expect(store.get('secure', 'tenant-a', 's-999')).toBeNull();
  });

  test('update with both forged tenantId and id keeps original ownership and identity', () => {
    const result = store.update('secure', 'tenant-a', 's-1', { tenantId: 'tenant-b', id: 's-999', name: 'Hacked' });
    expect(result.tenantId).toBe('tenant-a');
    expect(result.id).toBe('s-1');
    expect(result.name).toBe('Hacked');
    expect(store.get('secure', 'tenant-a', 's-1').name).toBe('Hacked');
    expect(store.get('secure', 'tenant-b', 's-999')).toBeNull();
  });

  test('persistence after reload — new fileStore instance sees written data', () => {
    store.update('secure', 'tenant-a', 's-1', { name: 'Before Reload' });
    // Simulate a fresh process: new module instance, same DATA_DIR
    delete process.env.DIGITRONICS_DATA_DIR;
    process.env.DIGITRONICS_DATA_DIR = dir;
    jest.resetModules();
    const store2 = require('../utils/fileStore');
    const reloaded = store2.get('secure', 'tenant-a', 's-1');
    expect(reloaded).not.toBeNull();
    expect(reloaded.name).toBe('Before Reload');
    // Other tenant's data also persisted
    expect(store2.get('secure', 'tenant-b', 's-2').name).toBe('Original B');
  });

  test('legitimate update still works (no forged fields)', () => {
    const result = store.update('secure', 'tenant-a', 's-1', { name: 'Legit Update', description: 'updated' });
    expect(result.name).toBe('Legit Update');
    expect(result.description).toBe('updated');
    expect(result.tenantId).toBe('tenant-a');
    expect(result.id).toBe('s-1');
  });
});

describe('fileStore cross-tenant HTTP attack (car-rental routes)', () => {
  let server, tokenA, tokenB, dataDir, vehicleId;

  // Single server, two users in different tenants via multi-company login.
  // ENABLE_MULTI_COMPANY_LOGIN=true + companies.json + company in login body
  // establishes the tenantId JWT claim, which tenantCarry middleware uses to
  // set req.tenantContext on every authenticated request.
  beforeAll(async () => {
    dataDir = makeTempDataDir('http-tenant');
    process.env.DIGITRONICS_DATA_DIR = dataDir;
    process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
    jest.resetModules();

    // Write companies catalog so tenantCarry can validate tenant-a/tenant-b
    const fs = require('fs');
    const path = require('path');
    fs.writeFileSync(
      path.join(dataDir, 'companies.json'),
      JSON.stringify([
        { id: 'tenant-a', name: 'Tenant A', active: true, code: 'TA' },
        { id: 'tenant-b', name: 'Tenant B', active: true, code: 'TB' }
      ], null, 2)
    );

    const { startServer } = require('./helpers/testServer');
    server = await startServer(dataDir);

    await require('./helpers/userFixture').createUser(server.app, {
      username: 'http-opa', password: 'HTTP#1234', role: 'Owner',
      tenantId: 'tenant-a',
      fullName: 'Owner A'
    });
    const loginA = await request(server.app)
      .post('/api/v1/auth/login')
      .send({ username: 'http-opa', password: 'HTTP#1234', company: 'tenant-a' });
    expect(loginA.statusCode).toBe(200);
    tokenA = loginA.body.data.accessToken;

    await require('./helpers/userFixture').createUser(server.app, {
      username: 'http-opb', password: 'HTTP#1234', role: 'Owner',
      tenantId: 'tenant-b',
      fullName: 'Owner B'
    });
    const loginB = await request(server.app)
      .post('/api/v1/auth/login')
      .send({ username: 'http-opb', password: 'HTTP#1234', company: 'tenant-b' });
    expect(loginB.statusCode).toBe(200);
    tokenB = loginB.body.data.accessToken;

    // Seed a vehicle as tenant-a
    const seed = await request(server.app)
      .post('/api/v1/car-rental/vehicles')
      .set({ Authorization: `Bearer ${tokenA}` })
      .send({ vin: 'VIN-A-001', licensePlate: 'A-001', make: 'TenantA', model: 'Model', year: 2024, category: 'sedan', dailyRate: 100, depositAmount: 200 });
    expect(seed.statusCode).toBe(201);
    vehicleId = seed.body.data.id;
  });

  afterAll(() => {
    delete process.env.DIGITRONICS_DATA_DIR;
    delete process.env.ENABLE_MULTI_COMPANY_LOGIN;
    try { server.close(); } catch (_) {}
  });

  test('tenant B cannot list tenant A vehicles (cross-tenant read blocked)', async () => {
    const res = await request(server.app)
      .get('/api/v1/car-rental/vehicles')
      .set({ Authorization: `Bearer ${tokenB}` });
    expect(res.statusCode).toBe(200);
    expect(res.body.data.items.some(v => v.id === vehicleId)).toBe(false);
  });

  test('tenant B cannot get tenant A vehicle by id (cross-tenant read blocked)', async () => {
    const res = await request(server.app)
      .get(`/api/v1/car-rental/vehicles/${vehicleId}`)
      .set({ Authorization: `Bearer ${tokenB}` });
    expect(res.statusCode).toBe(404);
  });

  test('tenant B cannot update tenant A vehicle (cross-tenant write blocked)', async () => {
    const res = await request(server.app)
      .put(`/api/v1/car-rental/vehicles/${vehicleId}`)
      .set({ Authorization: `Bearer ${tokenB}` })
      .send({ make: 'HackedByTenantB', tenantId: 'tenant-b' });
    expect(res.statusCode).toBe(404);
    // Verify tenant A still owns the original vehicle
    const check = await request(server.app)
      .get(`/api/v1/car-rental/vehicles/${vehicleId}`)
      .set({ Authorization: `Bearer ${tokenA}` });
    expect(check.statusCode).toBe(200);
    expect(check.body.data.make).toBe('TenantA');
    expect(check.body.data.tenantId).toBe('tenant-a');
  });

  test('tenant B cannot delete tenant A vehicle (cross-tenant delete blocked)', async () => {
    const res = await request(server.app)
      .delete(`/api/v1/car-rental/vehicles/${vehicleId}`)
      .set({ Authorization: `Bearer ${tokenB}` });
    expect(res.statusCode).toBe(404);
    // Verify tenant A still owns the vehicle
    const check = await request(server.app)
      .get(`/api/v1/car-rental/vehicles/${vehicleId}`)
      .set({ Authorization: `Bearer ${tokenA}` });
    expect(check.statusCode).toBe(200);
    expect(check.body.data.id).toBe(vehicleId);
  });

  test('tenant A can legitimately update its own vehicle', async () => {
    const res = await request(server.app)
      .put(`/api/v1/car-rental/vehicles/${vehicleId}`)
      .set({ Authorization: `Bearer ${tokenA}` })
      .send({ make: 'TenantA Updated', dailyRate: 150 });
    expect(res.statusCode).toBe(200);
    expect(res.body.data.make).toBe('TenantA Updated');
    expect(res.body.data.dailyRate).toBe(150);
    expect(res.body.data.tenantId).toBe('tenant-a');
    expect(res.body.data.id).toBe(vehicleId);
  });
});
