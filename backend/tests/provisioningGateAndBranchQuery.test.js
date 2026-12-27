'use strict';

const fs = require('fs');
const request = require('supertest');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir } = require('./helpers/testData');

describe('ENABLE_PUBLIC_PROVISIONING', () => {
  const saved = process.env.ENABLE_PUBLIC_PROVISIONING;
  const dirs = [];
  afterAll(() => {
    if (saved === undefined) delete process.env.ENABLE_PUBLIC_PROVISIONING; else process.env.ENABLE_PUBLIC_PROVISIONING = saved;
    dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true }));
  });
  async function post(value) {
    if (value === undefined) delete process.env.ENABLE_PUBLIC_PROVISIONING; else process.env.ENABLE_PUBLIC_PROVISIONING = value;
    const dir = makeTempDataDir('signup-gate'); dirs.push(dir);
    const { app } = await startServer(dir, { AUTH_REQUIRED: 'true' });
    return request(app).post('/api/v1/platform-public/onboarding/provision').send({});
  }
  test('closed: 403 PROVISIONING_CLOSED before any processing', async () => {
    const res = await post('false');
    expect(res.statusCode).toBe(403);
    expect(JSON.stringify(res.body)).toMatch(/PROVISIONING_CLOSED/);
  });
  test('default: signup stays open (reaches validation)', async () => {
    expect((await post(undefined)).statusCode).not.toBe(403);
  });
});

describe('branch scope survives a re-parsing req.query getter (Express 5)', () => {
  test('the forced branch is what handlers read', () => {
    jest.resetModules();
    const branchStore = require('../middleware/branchStore');
    jest.spyOn(branchStore, 'get').mockReturnValue('branch-1');
    const proto = {};
    Object.defineProperty(proto, 'query', { get: () => ({ page: '2' }), configurable: true, enumerable: true });
    const req = Object.create(proto);
    req.method = 'GET';
    req.path = '/api/v1/sales';
    const next = jest.fn();
    branchStore.branchScope(req, {}, next);
    expect(next).toHaveBeenCalled();
    expect(req.query).toEqual({ page: '2', branch: 'branch-1' });
  });
});
