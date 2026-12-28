// Production authentication startup validation tests.
// Verifies that AUTH_REQUIRED=true and a strong JWT_SECRET are mandatory
// in NODE_ENV=production, and that development mode retains open behavior.
const config = require('../config');

function withEnv(env, fn) {
  const prev = {};
  for (const key of Object.keys(env)) {
    prev[key] = process.env[key];
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  jest.resetModules();
  try {
    return fn(require('../config'));
  } finally {
    for (const key of Object.keys(env)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
    jest.resetModules();
    require('../config');
  }
}

describe('Production authentication startup guard', () => {
  test('Development mode: no AUTH_REQUIRED, weak JWT_SECRET — passes', () => {
    withEnv({ NODE_ENV: 'development', AUTH_REQUIRED: undefined, JWT_SECRET: undefined, JWT_REFRESH_SECRET: undefined }, (cfg) => {
      const result = cfg.validateProductionConfig(cfg);
      expect(result.fatal).toEqual([]);
      expect(cfg.authRequired).toBe(false);
    });
  });

  test('Development mode: AUTH_REQUIRED=false — passes (legacy open mode allowed)', () => {
    withEnv({ NODE_ENV: 'development', AUTH_REQUIRED: 'false', JWT_SECRET: 'dev-secret', JWT_REFRESH_SECRET: undefined }, (cfg) => {
      const result = cfg.validateProductionConfig(cfg);
      expect(result.fatal).toEqual([]);
      expect(cfg.authRequired).toBe(false);
    });
  });

  test('Test mode: no AUTH_REQUIRED — passes', () => {
    withEnv({ NODE_ENV: 'test', AUTH_REQUIRED: undefined, JWT_SECRET: undefined, JWT_REFRESH_SECRET: undefined }, (cfg) => {
      const result = cfg.validateProductionConfig(cfg);
      expect(result.fatal).toEqual([]);
    });
  });

  test('Production: missing AUTH_REQUIRED — fatal', () => {
    withEnv({ NODE_ENV: 'production', AUTH_REQUIRED: undefined, JWT_SECRET: 'strong-secret-at-least-32-chars-long', JWT_REFRESH_SECRET: 'different-strong-refresh-secret-32-chars-long' }, (cfg) => {
      const result = cfg.validateProductionConfig(cfg);
      expect(result.fatal.length).toBeGreaterThan(0);
      expect(result.fatal.some((m) => m.includes('AUTH_REQUIRED'))).toBe(true);
      expect(cfg.authRequired).toBe(false);
    });
  });

  test('Production: AUTH_REQUIRED=false — fatal', () => {
    withEnv({ NODE_ENV: 'production', AUTH_REQUIRED: 'false', JWT_SECRET: 'strong-secret-at-least-32-chars-long', JWT_REFRESH_SECRET: 'different-strong-refresh-secret-32-chars-long' }, (cfg) => {
      const result = cfg.validateProductionConfig(cfg);
      expect(result.fatal.length).toBeGreaterThan(0);
      expect(result.fatal.some((m) => m.includes('AUTH_REQUIRED'))).toBe(true);
      expect(cfg.authRequired).toBe(false);
    });
  });

  test('Production: missing JWT_SECRET — fatal', () => {
    withEnv({ NODE_ENV: 'production', AUTH_REQUIRED: 'true', JWT_SECRET: undefined, JWT_REFRESH_SECRET: 'different-strong-refresh-secret-32-chars-long' }, (cfg) => {
      const result = cfg.validateProductionConfig(cfg);
      expect(result.fatal.length).toBeGreaterThan(0);
      expect(result.fatal.some((m) => m.includes('JWT_SECRET'))).toBe(true);
    });
  });

  test('Production: JWT_SECRET=dev-secret — fatal', () => {
    withEnv({ NODE_ENV: 'production', AUTH_REQUIRED: 'true', JWT_SECRET: 'dev-secret', JWT_REFRESH_SECRET: 'different-strong-refresh-secret-32-chars-long' }, (cfg) => {
      const result = cfg.validateProductionConfig(cfg);
      expect(result.fatal.length).toBeGreaterThan(0);
      expect(result.fatal.some((m) => m.includes('JWT_SECRET'))).toBe(true);
    });
  });

  test('Production: JWT_SECRET shorter than 32 chars — fatal', () => {
    withEnv({ NODE_ENV: 'production', AUTH_REQUIRED: 'true', JWT_SECRET: 'short', JWT_REFRESH_SECRET: 'different-strong-refresh-secret-32-chars-long' }, (cfg) => {
      const result = cfg.validateProductionConfig(cfg);
      expect(result.fatal.length).toBeGreaterThan(0);
      expect(result.fatal.some((m) => m.includes('JWT_SECRET'))).toBe(true);
    });
  });

  test('Production: valid config — passes', () => {
    withEnv({ NODE_ENV: 'production', AUTH_REQUIRED: 'true', JWT_SECRET: 'strong-secret-at-least-32-chars-long', JWT_REFRESH_SECRET: 'different-strong-refresh-secret-32-chars-long' }, (cfg) => {
      const result = cfg.validateProductionConfig(cfg);
      expect(result.fatal).toEqual([]);
      expect(cfg.authRequired).toBe(true);
    });
  });

  test('runProductionStartupGate: production + invalid config — returns ok=false', () => {
    const log = { error: jest.fn(), warn: jest.fn() };
    withEnv({ NODE_ENV: 'production', AUTH_REQUIRED: undefined, JWT_SECRET: 'dev-secret', JWT_REFRESH_SECRET: undefined }, (cfg) => {
      const result = cfg.runProductionStartupGate(cfg, log);
      expect(result.ok).toBe(false);
      expect(result.fatal.length).toBeGreaterThan(0);
      expect(log.error).toHaveBeenCalled();
    });
  });

  test('runProductionStartupGate: production + valid config — returns ok=true', () => {
    const log = { error: jest.fn(), warn: jest.fn() };
    withEnv({ NODE_ENV: 'production', AUTH_REQUIRED: 'true', JWT_SECRET: 'strong-secret-at-least-32-chars-long', JWT_REFRESH_SECRET: 'different-strong-refresh-secret-32-chars-long' }, (cfg) => {
      const result = cfg.runProductionStartupGate(cfg, log);
      expect(result.ok).toBe(true);
      expect(result.fatal).toEqual([]);
    });
  });
});
