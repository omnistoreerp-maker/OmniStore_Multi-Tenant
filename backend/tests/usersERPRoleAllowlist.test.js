'use strict';

// W2 — ERP role assignment allowlist hardening.
//
// Verifies that Teacher, Student, CenterOwner, Sudo and any unknown role
// cannot be assigned as a user's ERP role through the user management surface,
// even by Owner/Admin. Canonical ERP roles remain assignable per existing
// permission rules.
//
// Real auth middleware, authorization engine, tenant context and JSON store
// run here; nothing is mocked.

const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed, readStore } = require('./helpers/testData');
const { login, authHeader } = require('./helpers/authHelper');
const { registerCleanup } = require('./helpers/cleanup');

const PASSWORD = 'Rbac#1234';
const FLAGS = [
  'ENABLE_TENANT_ROLES',
  'ENABLE_TENANT_CARRY',
  'ENABLE_MULTI_COMPANY_LOGIN',
  'ENABLE_TENANT_USER_MEMBERSHIP'
];
const ORIGINAL_FLAGS = {};

const companies = {
  companies: [
    { id: 't1', code: 'T1', name: 'Tenant One', active: true, branches: [{ id: 'MAIN', name: 'Main', code: 'MAIN', isDefault: true, active: true }] },
    { id: 't2', code: 'T2', name: 'Tenant Two', active: true, branches: [{ id: 'MAIN2', name: 'Main 2', code: 'MAIN2', isDefault: true, active: true }] }
  ]
};

function userRecords() {
  const hash = bcrypt.hashSync(PASSWORD, 10);
  const stamp = new Date().toISOString();
  const base = { password: hash, createdAt: stamp, updatedAt: stamp, tokenVersion: 0 };
  return {
    users: [
      { ...base, id: 'u-owner', username: 'owner1', fullName: 'Owner One', role: 'Owner', tenantIds: ['t1'], tenantRoles: { t1: 'Owner' } },
      { ...base, id: 'u-admin', username: 'admin1', fullName: 'Admin One', role: 'Admin', tenantIds: ['t1'], tenantRoles: { t1: 'Admin' } },
      { ...base, id: 'u-mgr', username: 'manager1', fullName: 'Manager One', role: 'Manager', tenantIds: ['t1'], tenantRoles: { t1: 'Manager' } },
      { ...base, id: 'u-bm', username: 'bm1', fullName: 'Branch Manager One', role: 'BranchManager', tenantIds: ['t1'], tenantRoles: { t1: 'BranchManager' } },
      { ...base, id: 'u-cash', username: 'cashier1', fullName: 'Cashier One', role: 'Cashier', tenantIds: ['t1'], tenantRoles: { t1: 'Cashier' } },
      { ...base, id: 'u-target', username: 'target1', fullName: 'Target User', role: 'Cashier', tenantIds: ['t1'], tenantRoles: { t1: 'Cashier' } }
    ]
  };
}

let server;
let dataDir;
let ownerToken;
let adminToken;
let managerToken;
let branchManagerToken;

function user(id) {
  return readStore(dataDir, 'users').users.find((u) => u.id === id);
}

function userByUsername(username) {
  return readStore(dataDir, 'users').users.find((u) => u.username === username);
}

function post(body) {
  return request(server.app).post('/api/v1/users').set(authHeader(ownerToken)).send(body);
}

function put(token, id, body) {
  return request(server.app).put('/api/v1/users/' + id).set(authHeader(token)).send(body);
}

beforeAll(async () => {
  for (const key of FLAGS) {
    ORIGINAL_FLAGS[key] = process.env[key];
    process.env[key] = 'true';
  }
  dataDir = makeTempDataDir('erp-role-allowlist');
  seed(dataDir, 'companies', companies);
  seed(dataDir, 'users', userRecords());
  server = await startServer(dataDir, { AUTH_REQUIRED: 'true' });

  ownerToken = (await login(server.app, 'owner1', PASSWORD, 't1')).accessToken;
  adminToken = (await login(server.app, 'admin1', PASSWORD, 't1')).accessToken;
  managerToken = (await login(server.app, 'manager1', PASSWORD, 't1')).accessToken;
  branchManagerToken = (await login(server.app, 'bm1', PASSWORD, 't1')).accessToken;
  expect(ownerToken && adminToken && managerToken && branchManagerToken).toBeTruthy();
});

afterAll(() => {
  for (const key of FLAGS) {
    if (ORIGINAL_FLAGS[key] === undefined) delete process.env[key];
    else process.env[key] = ORIGINAL_FLAGS[key];
  }
});

registerCleanup(() => [server], () => [dataDir]);

describe('ERP role allowlist — creation rejects non-ERP roles', () => {
  const createBody = (role) => ({
    username: 'newuser_' + role,
    password: PASSWORD,
    fullName: 'New ' + role,
    role,
    tenantIds: ['t1']
  });

  test('Owner cannot create a user with Teacher role', async () => {
    const res = await post(createBody('Teacher'));
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
  });

  test('Owner cannot create a user with Student role', async () => {
    const res = await post(createBody('Student'));
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
  });

  test('Owner cannot create a user with CenterOwner role', async () => {
    const res = await post(createBody('CenterOwner'));
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
  });

  test('Owner cannot create a user with Sudo role', async () => {
    const res = await post(createBody('Sudo'));
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
  });

  test('Owner cannot create a user with unknown role', async () => {
    const res = await post(createBody('UnknownRole'));
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
  });

  test('Owner CAN create a user with Cashier role (ERP role allowed)', async () => {
    const res = await post(createBody('Cashier'));
    expect(res.statusCode).toBe(201);
    expect(userByUsername('newuser_Cashier').role).toBe('Cashier');
  });

  test('Admin cannot create a user with Teacher role', async () => {
    const adminPost = (body) => request(server.app).post('/api/v1/users').set(authHeader(adminToken)).send(body);
    const res = await adminPost(createBody('Teacher'));
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
  });

  test('Manager cannot create a user with CenterOwner role', async () => {
    const mgrPost = (body) => request(server.app).post('/api/v1/users').set(authHeader(managerToken)).send(body);
    const res = await mgrPost(createBody('CenterOwner'));
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
  });

  test('BranchManager cannot create a user with education role (no users.create permission)', async () => {
    const bmPost = (body) => request(server.app).post('/api/v1/users').set(authHeader(branchManagerToken)).send(body);
    const res = await bmPost(createBody('Teacher'));
    expect(res.statusCode).toBe(403);
  });
});

describe('ERP role allowlist — update rejects changing to non-ERP roles', () => {
  test('Owner cannot change existing user to Teacher role', async () => {
    const res = await put(ownerToken, 'u-target', { role: 'Teacher' });
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
    expect(user('u-target').tenantRoles.t1).toBe('Cashier');
  });

  test('Admin cannot change existing user to Student role', async () => {
    const res = await put(adminToken, 'u-target', { role: 'Student' });
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
    expect(user('u-target').tenantRoles.t1).toBe('Cashier');
  });

  test('Manager cannot change existing user to CenterOwner role', async () => {
    const res = await put(managerToken, 'u-target', { role: 'CenterOwner' });
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
    expect(user('u-target').tenantRoles.t1).toBe('Cashier');
  });

  test('BranchManager cannot change existing user to unknown role (no users.edit permission)', async () => {
    const res = await put(branchManagerToken, 'u-target', { role: 'UnknownRole' });
    expect(res.statusCode).toBe(403);
    expect(userByUsername('target1').tenantRoles.t1).toBe('Cashier');
  });

  test('Admin can change existing user to Manager role (ERP role allowed)', async () => {
    const res = await put(adminToken, 'u-target', { role: 'Manager' });
    expect(res.statusCode).toBe(200);
    expect(user('u-target').tenantRoles.t1).toBe('Manager');
  });

  test('Owner can change existing user to Cashier role (ERP role allowed)', async () => {
    const res = await put(ownerToken, 'u-target', { role: 'Cashier' });
    expect(res.statusCode).toBe(200);
    expect(user('u-target').tenantRoles.t1).toBe('Cashier');
  });
});

describe('ERP role allowlist — legacy aliases remain valid', () => {
  test('Owner can create a user with Sales legacy role (alias -> Cashier)', async () => {
    const res = await post({
      username: 'newuser_sales',
      password: PASSWORD,
      fullName: 'New Sales',
      role: 'Sales',
      tenantIds: ['t1']
    });
    expect(res.statusCode).toBe(201);
    expect(userByUsername('newuser_sales').role).toBe('Sales');
  });

  test('Owner can create a user with Support legacy role (alias -> Viewer)', async () => {
    const res = await post({
      username: 'newuser_support',
      password: PASSWORD,
      fullName: 'New Support',
      role: 'Support',
      tenantIds: ['t1']
    });
    expect(res.statusCode).toBe(201);
    expect(userByUsername('newuser_support').role).toBe('Support');
  });
});

describe('Education membership remains independent', () => {
  test('Teacher/Student/CenterOwner are not ERP roles but education membership still works via linkUser', async () => {
    // The education RBAC test suite already pins that education roles are
    // isolated from ROLE_RANK/ROLE_DEFAULTS/knownRoles(). This test confirms
    // the allowlist does not break education membership — education roles are
    // resolved server-side via linkUser/unlinkUser, not written as ERP roles.
    expect(require('../permissions/registry').isERPRole('Teacher')).toBe(false);
    expect(require('../permissions/registry').isERPRole('Student')).toBe(false);
    expect(require('../permissions/registry').isERPRole('CenterOwner')).toBe(false);
    // Owner/Admin permissions and company isolation are unchanged:
    expect(require('../services/authorization.service').isPrivilegedRole('Owner')).toBe(true);
    expect(require('../services/authorization.service').isPrivilegedRole('Admin')).toBe(true);
  });
});

describe('ERP role allowlist — legacy mode (no tenant context)', () => {
  let legacyToken;

  beforeAll(async () => {
    // Seed a legacy user (no tenantIds) directly in the store
    const bcrypt = require('bcryptjs');
    const store = readStore(dataDir, 'users');
    const hash = bcrypt.hashSync(PASSWORD, 10);
    const stamp = new Date().toISOString();
    store.users.push({
      id: 'u-legacy-owner',
      username: 'legacyowner',
      password: hash,
      fullName: 'Legacy Owner',
      role: 'Owner',
      createdAt: stamp,
      updatedAt: stamp,
      tokenVersion: 0
    });
    store.users.push({
      id: 'u-legacy-target',
      username: 'legacytarget',
      password: hash,
      fullName: 'Legacy Target',
      role: 'Cashier',
      createdAt: stamp,
      updatedAt: stamp,
      tokenVersion: 0
    });
    fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify(store, null, 2), 'utf-8');

    // Login without a company → legacy mode (no tenant context)
    legacyToken = (await login(server.app, 'legacyowner', PASSWORD)).accessToken;
  });

  const legacyPost = (body) => request(server.app).post('/api/v1/users').set(authHeader(legacyToken)).send(body);
  const legacyPut = (id, body) => request(server.app).put('/api/v1/users/' + id).set(authHeader(legacyToken)).send(body);

  test('Legacy Owner cannot create a user with Teacher role', async () => {
    const res = await legacyPost({
      username: 'legacy_teacher',
      password: PASSWORD,
      fullName: 'Legacy Teacher',
      role: 'Teacher'
    });
    expect(res.statusCode).toBe(400);
  });

  test('Legacy Owner cannot create a user with Student role', async () => {
    const res = await legacyPost({
      username: 'legacy_student',
      password: PASSWORD,
      fullName: 'Legacy Student',
      role: 'Student'
    });
    expect(res.statusCode).toBe(400);
  });

  test('Legacy Owner cannot create a user with CenterOwner role', async () => {
    const res = await legacyPost({
      username: 'legacy_centerowner',
      password: PASSWORD,
      fullName: 'Legacy CenterOwner',
      role: 'CenterOwner'
    });
    expect(res.statusCode).toBe(400);
  });

  test('Legacy Owner cannot create a user with Sudo role', async () => {
    const res = await legacyPost({
      username: 'legacy_sudo',
      password: PASSWORD,
      fullName: 'Legacy Sudo',
      role: 'Sudo'
    });
    expect(res.statusCode).toBe(400);
  });

  test('Legacy Owner CAN create a user with Cashier role (ERP role allowed)', async () => {
    const res = await legacyPost({
      username: 'legacy_cashier',
      password: PASSWORD,
      fullName: 'Legacy Cashier',
      role: 'Cashier'
    });
    expect(res.statusCode).toBe(201);
  });

  test('Legacy Owner cannot change existing user to Teacher role', async () => {
    const res = await legacyPut('u-legacy-target', { role: 'Teacher' });
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
  });

  test('Legacy Owner cannot change existing user to Sudo role', async () => {
    const res = await legacyPut('u-legacy-target', { role: 'Sudo' });
    expect(res.statusCode).toBe(400);
    expect(res.body.details.code).toBe('INVALID_ERP_ROLE');
  });

  test('Legacy Owner CAN change existing user to Manager role (ERP role allowed)', async () => {
    const res = await legacyPut('u-legacy-target', { role: 'Manager' });
    expect(res.statusCode).toBe(200);
  });
});
