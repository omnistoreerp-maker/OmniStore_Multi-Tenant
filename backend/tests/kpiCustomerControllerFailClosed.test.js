'use strict';
// M5 Objective 2 — Customer-controller fail-closed integration test.
//
// Proves that when ENABLE_TENANT_CARRY=false:
//   - The authenticated request carries a signed tenantId claim in the JWT.
//   - req.tenantContext is absent (tenantCarry is a no-op).
//   - GET /api/v1/customers/stats returns HTTP 403.
//   - No global or tenant-wide customer aggregate is returned.
//
// This confirms the controller requires validated req.tenantContext and does
// NOT fall back to the signed JWT tenantId claim (trustedTenantId fallback).

const fs = require('fs');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { startServer, TEST_JWT_SECRET } = require('./helpers/testServer');
const { makeTempDataDir, seed } = require('./helpers/testData');

const companies = { companies: [
  { id: 'corp-a', name: 'Corp A', code: 'CA', active: true }
]};

// Owner user: bypasses requirePermission role gate (Owner/Admin short-circuit).
const users = { users: [
  { id: 'u-owner-a', username: 'ownera', password: 'Pass#123', role: 'Owner', fullName: 'Owner A', tenantIds: ['corp-a'], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
]};

// No customer records — even if the controller leaked, the aggregate would be
// empty. The key assertion is 403, not data shape.
const customers = { customers: [] };

let server, dataDir, token;

function signToken(overrides) {
  const user = { sub: 'u-owner-a', username: 'ownera', role: 'Owner', tenantId: 'corp-a', ...overrides };
  return jwt.sign({ ...user, type: 'access', jti: 'jti-' + Date.now() }, TEST_JWT_SECRET, { expiresIn: '15m' });
}

describe('Objective 2 — customers/stats fail-closed without tenantContext', () => {
  beforeAll(async () => {
    process.env.ENABLE_TENANT_CARRY = 'false';
    delete process.env.ENABLE_TENANT_FILTERING;

    dataDir = makeTempDataDir('customer-controller-failclosed');
    seed(dataDir, 'companies', companies);
    seed(dataDir, 'users', users);
    seed(dataDir, 'customers', customers);

    const s = await startServer(dataDir, { AUTH_REQUIRED: 'true' });
    server = s.app;

    // JWT carries a signed tenantId claim, but ENABLE_TENANT_CARRY=false means
    // tenantCarry is a no-op → req.tenantContext stays absent.
    token = signToken();
  });

  afterAll(() => {
    if (dataDir) { try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {} }
    delete process.env.ENABLE_TENANT_CARRY;
    delete process.env.ENABLE_TENANT_FILTERING;
  });

  test('GET /api/v1/customers/stats returns 403 when req.tenantContext is absent (JWT tenantId claim present)', async () => {
    const res = await request(server)
      .get('/api/v1/customers/stats')
      .set('Authorization', 'Bearer ' + token);

    expect(res.statusCode).toBe(403);
    // No customer aggregate in the body — fail closed, nothing leaked.
    expect(res.body.success).toBe(false);
    expect(res.body.data).toBeUndefined();
    expect(res.body.message).toMatch(/Tenant context required/i);
  });
});
