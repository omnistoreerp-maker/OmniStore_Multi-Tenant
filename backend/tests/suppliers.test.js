// Endpoint tests for the Suppliers module:
// CRUD, validation 400s, 404s, stats, and search/filter parameters.
const request = require('supertest');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir } = require('./helpers/testData');
const { registerCleanup } = require('./helpers/cleanup');
const { createUser, login, authHeader } = require('./helpers/authHelper');

const PATH = '/api/v1/suppliers';
let server;
let dataDir;
let token;

registerCleanup(() => [server], () => [dataDir]);

beforeAll(async () => {
  dataDir = makeTempDataDir('suppliers');
  server = await startServer(dataDir);
  await createUser(server.app, { username: 'suppliers-tester', password: 'Suppl#1234', role: 'Owner' });
  const session = await login(server.app, 'suppliers-tester', 'Suppl#1234');
  token = session.accessToken;
  await request(server.app).post(PATH).set(authHeader(token)).send({
    id: 'SUP-900001',
    name: 'Cairo Components',
    phone: '01000000001',
    email: 'cairo@example.com',
    address: '10 Cairo St',
    balance: 500
  });
  await request(server.app).post(PATH).set(authHeader(token)).send({
    id: 'SUP-900002',
    name: 'Delta Electronics',
    phone: '01000000002',
    email: 'delta@example.com',
    address: '20 Delta St',
    balance: 0
  });
});

describe('Suppliers CRUD', () => {
  test('POST creates a supplier (201) with timestamps', async () => {
    const res = await request(server.app).post(PATH).set(authHeader(token)).send({
      id: 'SUP-900003',
      name: 'Alex Trading',
      phone: '01000000003',
      balance: 250
    });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.id).toBe('SUP-900003');
    expect(res.body.data.createdAt).toBeTruthy();
    expect(res.body.data.updatedAt).toBeTruthy();
  });

  test('POST without name returns 400', async () => {
    const res = await request(server.app).post(PATH).set(authHeader(token)).send({ phone: '01000000004' });
    expect(res.statusCode).toBe(400);
  });

  test('POST with non-string name returns 400', async () => {
    const res = await request(server.app).post(PATH).set(authHeader(token)).send({ name: 123, phone: '01000000005' });
    expect(res.statusCode).toBe(400);
  });

  test('POST with duplicate id returns 400', async () => {
    const res = await request(server.app).post(PATH).set(authHeader(token)).send({
      id: 'SUP-900001',
      name: 'Dup Supplier',
      phone: '01000000006'
    });
    expect(res.statusCode).toBe(400);
  });

  test('GET list returns suppliers with pagination metadata', async () => {
    const res = await request(server.app).get(PATH).set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.data.suppliers)).toBe(true);
    expect(res.body.data.suppliers.length).toBeGreaterThanOrEqual(3);
    expect(typeof res.body.data.total).toBe('number');
  });

  test('GET by id returns the supplier', async () => {
    const res = await request(server.app).get(`${PATH}/SUP-900001`).set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.name).toBe('Cairo Components');
  });

  test('GET by unknown id returns 404', async () => {
    const res = await request(server.app).get(`${PATH}/SUP-000000`).set(authHeader(token));
    expect(res.statusCode).toBe(404);
  });

  test('PUT updates the supplier', async () => {
    const res = await request(server.app).put(`${PATH}/SUP-900003`).set(authHeader(token)).send({ name: 'Updated Supplier', phone: '01000000007' });
    expect(res.statusCode).toBe(200);
    expect(res.body.data.name).toBe('Updated Supplier');
    expect(res.body.data.phone).toBe('01000000007');
    expect(res.body.data.id).toBe('SUP-900003');
  });

  test('PUT with unknown id returns 404', async () => {
    const res = await request(server.app).put(`${PATH}/SUP-000000`).set(authHeader(token)).send({ name: 'x' });
    expect(res.statusCode).toBe(404);
  });

  test('DELETE removes the supplier', async () => {
    const res = await request(server.app).delete(`${PATH}/SUP-900003`).set(authHeader(token));
    expect(res.statusCode).toBe(200);
    const after = await request(server.app).get(`${PATH}/SUP-900003`).set(authHeader(token));
    expect(after.statusCode).toBe(404);
  });

  test('DELETE with unknown id returns 404', async () => {
    const res = await request(server.app).delete(`${PATH}/SUP-000000`).set(authHeader(token));
    expect(res.statusCode).toBe(404);
  });
});

describe('Suppliers search and filters', () => {
  test('filter by name search', async () => {
    const res = await request(server.app).get(`${PATH}?search=cairo`).set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.suppliers).toHaveLength(1);
    expect(res.body.data.suppliers[0].id).toBe('SUP-900001');
  });

  test('filter by phone', async () => {
    const res = await request(server.app).get(`${PATH}?phone=01000000002`).set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.suppliers).toHaveLength(1);
    expect(res.body.data.suppliers[0].id).toBe('SUP-900002');
  });

  test('filter by email', async () => {
    const res = await request(server.app).get(`${PATH}?email=delta@example.com`).set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.suppliers).toHaveLength(1);
    expect(res.body.data.suppliers[0].id).toBe('SUP-900002');
  });

  test('filter by hasBalance true', async () => {
    const res = await request(server.app).get(`${PATH}?hasBalance=true`).set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.suppliers.every(s => Number(s.balance || 0) !== 0)).toBe(true);
  });

  test('filter by hasBalance false', async () => {
    const res = await request(server.app).get(`${PATH}?hasBalance=false`).set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.suppliers.every(s => Number(s.balance || 0) === 0)).toBe(true);
  });
});

describe('Suppliers stats', () => {
  test('stats aggregates count and totals', async () => {
    const res = await request(server.app).get(`${PATH}/stats`).set(authHeader(token));
    expect(res.statusCode).toBe(200);
    const s = res.body.data;
    expect(s.count).toBe(2); // SUP-900003 was deleted above
    expect(s.withPhone).toBe(2);
    expect(s.withEmail).toBe(2);
    expect(s.withBalance).toBe(1); // only SUP-900001 has balance 500
  });
});
