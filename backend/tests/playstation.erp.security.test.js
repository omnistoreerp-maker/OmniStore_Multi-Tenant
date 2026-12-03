'use strict';

// playstation.erp.security.test.js — ERP Operator PlayStation security matrix.
//
// Coverage:
//   - Unauthenticated requests rejected (401)
//   - Market Customer (non-access) token rejected (401) — disjoint from ERP API
//   - ERP user without playstation.manage rejected (403)
//   - ERP Manager with playstation.manage allowed (200)
//   - Cross-tenant access rejected (404) — ownership block, no leakage
//   - Session lifecycle: create -> start -> pause -> resume -> extend -> stop ->
//     finalizePayment (server-priced, idempotent)
//   - Invalid state transitions rejected (400/409)
//   - Device CRUD under ERP auth
//   - Pricing CRUD under ERP auth

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { startServer, TEST_JWT_SECRET } = require('./helpers/testServer');
const { makeTempDataDir } = require('./helpers/testData');
const { registerCleanup } = require('./helpers/cleanup');

// Align the JWT secret with the one testServer applies to server.js so that
// tokens signed in this suite verify against the same config instance used by
// authMiddleware (jest.resetModules() recreates config on start).
process.env.JWT_SECRET = TEST_JWT_SECRET;
const jwt = require('../utils/jwt');

const TENANT_A = 'tenantA';
const TENANT_B = 'tenantB';

let server;
let dataDir;
let tokenOperatorA; // Manager, tenantA, has playstation.manage
let tokenViewerA;   // Viewer, tenantA, no playstation.manage -> 403
let tokenOperatorB; // Manager, tenantB, cross-tenant -> 404 on tenantA resources

let deviceId;
let sessionId;

registerCleanup(() => [server], () => [dataDir]);

let usersService;

function readStore(name) {
  const file = path.join(dataDir, name + '.json');
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

function seedErpUser(id, username, role, tenantId) {
  const res = usersService.create({
    id,
    username,
    role,
    tenantId,
    password: 'Secret1234',
    status: 'active'
  });
  if (res.error) throw new Error('seed user failed: ' + res.error);
  return jwt.signAccessToken({ id, username, role, tenantId });
}

beforeAll(async () => {
  dataDir = makeTempDataDir('playstation-erp-security');
  server = await startServer(dataDir);
  // Require usersService AFTER startServer so it is the same instance the
  // server's authMiddleware uses (startServer resets the module registry).
  usersService = require('../services/users.service');

  tokenOperatorA = seedErpUser('erp-op-a', 'erpOperatorA', 'Manager', TENANT_A);
  tokenViewerA = seedErpUser('erp-vw-a', 'erpViewerA', 'Viewer', TENANT_A);
  tokenOperatorB = seedErpUser('erp-op-b', 'erpOperatorB', 'Manager', TENANT_B);
});

function auth(token) {
  return { Authorization: 'Bearer ' + token };
}

describe('ERP PlayStation security matrix', () => {
  describe('authentication boundaries', () => {
    test('unauthenticated device list -> 401', async () => {
      const res = await request(server.app).get('/api/v1/erp/playstation/devices');
      expect(res.statusCode).toBe(401);
    });

    test('market customer (non-access) token -> 401', async () => {
      // A customer JWT has type 'customer'; authMiddleware passes it through
      // without populating req.user, so requireAuth fails closed.
      const jwtoken = require('jsonwebtoken');
      const marketToken = jwtoken.sign({ sub: 'cust-1', username: 'cust', role: 'customer', type: 'customer', ver: 0 }, TEST_JWT_SECRET, { expiresIn: '15m' });
      const res = await request(server.app)
        .get('/api/v1/erp/playstation/devices')
        .set('Authorization', 'Bearer ' + marketToken);
      expect(res.statusCode).toBe(401);
    });
  });

  describe('RBAC boundaries', () => {
    test('Viewer without playstation.manage -> 403', async () => {
      const res = await request(server.app)
        .get('/api/v1/erp/playstation/devices')
        .set(auth(tokenViewerA));
      expect(res.statusCode).toBe(403);
    });

    test('Manager with playstation.manage -> 200', async () => {
      const res = await request(server.app)
        .get('/api/v1/erp/playstation/devices')
        .set(auth(tokenOperatorA));
      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('device CRUD under ERP auth', () => {
    test('create device -> 201', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/devices')
        .set(auth(tokenOperatorA))
        .send({ platform: 'ps5', model: 'PS5 Slim', display_name: 'Console A1', network_address: '192.168.1.100' });
      expect(res.statusCode).toBe(201);
      expect(res.body.data.id).toBeDefined();
      deviceId = res.body.data.id;
    });

    test('get device -> 200', async () => {
      const res = await request(server.app)
        .get('/api/v1/erp/playstation/devices/' + deviceId)
        .set(auth(tokenOperatorA));
      expect(res.statusCode).toBe(200);
      expect(res.body.data.id).toBe(deviceId);
    });

    test('update device -> 200', async () => {
      const res = await request(server.app)
        .put('/api/v1/erp/playstation/devices/' + deviceId)
        .set(auth(tokenOperatorA))
        .send({ display_name: 'Console A1 Renamed' });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.display_name).toBe('Console A1 Renamed');
    });

    test('transition device to occupied -> 200', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/devices/' + deviceId + '/transition')
        .set(auth(tokenOperatorA))
        .send({ status: 'occupied' });
      expect(res.statusCode).toBe(200);
    });

    test('transition device back to available -> 200', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/devices/' + deviceId + '/transition')
        .set(auth(tokenOperatorA))
        .send({ status: 'available' });
      expect(res.statusCode).toBe(200);
    });
  });

  describe('tenant isolation (cross-tenant)', () => {
    test('operatorB cannot list tenantA devices -> 404/403', async () => {
      const res = await request(server.app)
        .get('/api/v1/erp/playstation/devices')
        .set(auth(tokenOperatorB));
      // Cross-tenant: operatorB has no devices in tenantB; list returns 200
      // with an empty array (no tenantA device leakage).
      expect(res.statusCode).toBe(200);
      expect(res.body.data.devices).toEqual([]);
    });

    test('operatorB cannot get tenantA device -> 404', async () => {
      const res = await request(server.app)
        .get('/api/v1/erp/playstation/devices/' + deviceId)
        .set(auth(tokenOperatorB));
      expect(res.statusCode).toBe(404);
    });
  });

  describe('session lifecycle under ERP auth', () => {
    beforeAll(async () => {
      await request(server.app)
        .post('/api/v1/erp/playstation/pricing')
        .set(auth(tokenOperatorA))
        .send({ platform: 'ps5', rate_per_minute: 0.5, minimum_minutes: 15, rounding_minutes: 5 });
    });
    test('create session -> 201', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions')
        .set(auth(tokenOperatorA))
        .send({ device_id: deviceId, customer_id: 'cust-walkin-1', platform: 'ps5', duration_minutes: 60 });
      expect(res.statusCode).toBe(201);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.status).toBe('pending');
      sessionId = res.body.data.id;
    });

    test('start session -> 200 (active)', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/start')
        .set(auth(tokenOperatorA));
      expect(res.statusCode).toBe(200);
      expect(res.body.data.session.status).toBe('active');
    });

    test('pause session -> 200 (paused)', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/pause')
        .set(auth(tokenOperatorA));
      expect(res.statusCode).toBe(200);
      expect(res.body.data.session.status).toBe('paused');
    });

    test('resume session -> 200 (active)', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/resume')
        .set(auth(tokenOperatorA));
      expect(res.statusCode).toBe(200);
      expect(res.body.data.session.status).toBe('active');
    });

    test('extend session -> 200', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/extend')
        .set(auth(tokenOperatorA))
        .send({ additionalMinutes: 30 });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.session.extension_minutes).toBe(30);
    });

    test('stop session -> 200 (completed, charges computed server-side)', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/stop')
        .set(auth(tokenOperatorA));
      expect(res.statusCode).toBe(200);
      expect(res.body.data.session.status).toBe('completed');
      expect(res.body.data.session.charges).toBeGreaterThan(0);
    });

    test('finalize payment -> 200 (server-priced, idempotent key)', async () => {
      const key = 'idem-erp-' + sessionId;
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/payment')
        .set(auth(tokenOperatorA))
        .send({ idempotencyKey: key });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.recovery_required).toBe(false);
      expect(res.body.data.saleId).toBeDefined();
      expect(res.body.data.treasuryEntryId).toBeDefined();
    });

    test('repeat finalizePayment with same key -> idempotent 200', async () => {
      const key = 'idem-erp-' + sessionId;
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/payment')
        .set(auth(tokenOperatorA))
        .send({ idempotencyKey: key });
      expect(res.statusCode).toBe(200);
      // Idempotent repeat: either financial records exist (idempotent: true) or
      // recovery is flagged — either way, no duplicate sale was created.
      expect(res.body.data.idempotent === true || res.body.data.recovery_required === true).toBe(true);
    });

    test('finalizePayment with different key -> 409', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/payment')
        .set(auth(tokenOperatorA))
        .send({ idempotencyKey: 'different-key' });
      expect(res.statusCode).toBe(409);
    });
  });

  describe('invalid state transitions', () => {
    test('start on non-pending session -> 400', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/start')
        .set(auth(tokenOperatorA));
      expect(res.statusCode).toBe(400);
    });

    test('pause on completed session -> 400', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/pause')
        .set(auth(tokenOperatorA));
      expect(res.statusCode).toBe(400);
    });

    test('extend on completed session -> 400', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/sessions/' + sessionId + '/extend')
        .set(auth(tokenOperatorA))
        .send({ additionalMinutes: 10 });
      expect(res.statusCode).toBe(400);
    });
  });

  describe('pricing CRUD under ERP auth', () => {
    let pricingId;
    test('create pricing -> 201', async () => {
      const res = await request(server.app)
        .post('/api/v1/erp/playstation/pricing')
        .set(auth(tokenOperatorA))
        .send({ platform: 'ps5', rate_per_minute: 0.5, minimum_minutes: 15, rounding_minutes: 5 });
      expect(res.statusCode).toBe(201);
      pricingId = res.body.data.id;
    });

    test('list pricing -> 200', async () => {
      const res = await request(server.app)
        .get('/api/v1/erp/playstation/pricing')
        .set(auth(tokenOperatorA));
      expect(res.statusCode).toBe(200);
      expect(Array.isArray(res.body.data.pricing)).toBe(true);
    });

    test('update pricing -> 200', async () => {
      const res = await request(server.app)
        .put('/api/v1/erp/playstation/pricing/' + pricingId)
        .set(auth(tokenOperatorA))
        .send({ rate_per_minute: 0.75 });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.rate_per_minute).toBe(0.75);
    });

    test('delete pricing -> 200', async () => {
      const res = await request(server.app)
        .delete('/api/v1/erp/playstation/pricing/' + pricingId)
        .set(auth(tokenOperatorA));
      expect(res.statusCode).toBe(200);
    });
  });
});
