'use strict';

// TRUST_PROXY configuration: default stays 'loopback' (unchanged); invalid or
// spoofable values never widen trust.

const express = require('express');
const request = require('supertest');

function load(env) {
  jest.resetModules();
  const prev = process.env.TRUST_PROXY;
  if (env === undefined) delete process.env.TRUST_PROXY; else process.env.TRUST_PROXY = env;
  const config = require('../config');
  if (prev === undefined) delete process.env.TRUST_PROXY; else process.env.TRUST_PROXY = prev;
  return config;
}

describe('parseTrustProxy', () => {
  const { parseTrustProxy } = load(undefined);

  test('unset or blank keeps the legacy default (loopback)', () => {
    expect(parseTrustProxy(undefined)).toEqual({ value: 'loopback', warning: null });
    expect(parseTrustProxy('  ')).toEqual({ value: 'loopback', warning: null });
  });
  test.each(['false', 'off', 'no', 'none', '0'])('"%s" trusts nobody', (v) => {
    expect(parseTrustProxy(v).value).toBe(false);
  });
  test('integers are hop counts', () => {
    expect(parseTrustProxy('1').value).toBe(1);
    expect(parseTrustProxy('2').value).toBe(2);
  });
  test('IP, CIDR and keyword lists are accepted', () => {
    expect(parseTrustProxy('10.0.0.0/8').value).toBe('10.0.0.0/8');
    expect(parseTrustProxy('loopback, 172.16.0.0/12').value).toEqual(['loopback', '172.16.0.0/12']);
  });
  test('"true" is refused (spoofable) and falls back with a warning', () => {
    const r = parseTrustProxy('true');
    expect(r.value).toBe('loopback');
    expect(r.warning).toMatch(/not allowed/);
  });
  test('garbage falls back with a warning', () => {
    const r = parseTrustProxy('<script>');
    expect(r.value).toBe('loopback');
    expect(r.warning).toMatch(/invalid/);
  });
});

describe('config wiring and client IP behaviour', () => {
  function appWith(trust) {
    const app = express();
    app.set('trust proxy', trust);
    app.get('/ip', (req, res) => res.json({ ip: req.ip }));
    return app;
  }
  const XFF = { 'X-Forwarded-For': '203.0.113.7' };

  test('default config exposes loopback and no warning', () => {
    const c = load(undefined);
    expect(c.trustProxy).toBe('loopback');
    expect(c.trustProxyWarning).toBeNull();
  });
  test('config reflects TRUST_PROXY=1', () => {
    expect(load('1').trustProxy).toBe(1);
  });
  test('startup validation surfaces the TRUST_PROXY warning', () => {
    const c = load('true');
    const res = c.validateProductionConfig(Object.assign({}, c, { isProduction: true, jwtSecret: 'a'.repeat(40), jwtRefreshSecret: 'b'.repeat(40), jwtRefreshSecretExplicit: true, authRequired: true, corsOrigins: 'https://x.example', tokenStoreExplicit: true }));
    expect(res.warnings.some(w => /TRUST_PROXY=true is not allowed/.test(w))).toBe(true);
  });
  test('trust=1 reads the client IP from X-Forwarded-For (real proxy in front)', async () => {
    const res = await request(appWith(1)).get('/ip').set(XFF);
    expect(res.body.ip).toBe('203.0.113.7');
  });
  test('trust=false ignores X-Forwarded-For (cannot be spoofed)', async () => {
    const res = await request(appWith(false)).get('/ip').set(XFF);
    expect(res.body.ip).not.toBe('203.0.113.7');
  });
});
