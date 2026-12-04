'use strict';

// Isolated CI runner for the Education E2E verification suite.
//
// Responsibilities:
//  1. Create a fresh temporary test data directory.
//  2. Run tests/e2e/setup-fixtures.cjs to seed users, centers, teachers,
//     students via real backend services against that temp dir.
//  3. Start backend/server.js on port 3099 with the same env vars.
//  4. Wait for /health readiness endpoint with a clear timeout.
//  5. Run tests/e2e/verify-education-e2e.cjs (real Playwright + real backend).
//  6. Preserve the real exit code of verify-education-e2e.cjs.
//  7. Terminate the backend child process in all cases.
//  8. Delete ONLY the temp data directory created by this runner,
//     after the backend process has stopped.
//  9. Print a clear failure log without secrets/tokens/passwords.
//
// Portable: runs on Linux CI and locally on Windows.
// No mocks: real Express app, real middleware, real authorization, real Playwright.

const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const BACKEND_PORT = 3099;
const HEALTH_URL = `http://127.0.0.1:${BACKEND_PORT}/health`;

let backendProc = null;
let dataDir = null;

function log(msg) {
  console.log('[run-education-e2e] ' + msg);
}

function fail(msg) {
  console.error('[run-education-e2e][FATAL] ' + msg);
  process.exit(1);
}

function cleanup() {
  // Stop backend child process tree if running.
  if (backendProc && !backendProc.killed) {
    try {
      backendProc.kill('SIGTERM');
    } catch (_) {}
    backendProc = null;
  }
  // Delete ONLY the temp data directory this runner created.
  if (dataDir && fs.existsSync(dataDir)) {
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {}
  }
}

// Always clean up on exit (SIGINT, SIGTERM, normal completion).
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(130); });
process.on('SIGTERM', () => { cleanup(); process.exit(143); });

(async () => {
  // 1. Fresh temp data dir created by this runner only.
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnistore-e2e-ci-'));
  process.env.DIGITRONICS_DATA_DIR = dataDir;
  process.env.PORT = String(BACKEND_PORT);
  process.env.NODE_ENV = process.env.NODE_ENV || 'test';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-jest-suites';
  process.env.AUTH_REQUIRED = 'true';
  process.env.ENABLE_TENANT_CARRY = 'true';
  process.env.ENABLE_TENANT_ROLES = 'false';
  process.env.ENABLE_MULTI_COMPANY_LOGIN = 'false';
  process.env.RATE_LIMIT_MAX = '1000000';
  process.env.LOG_FILE = '';
  process.env.PLATFORM_ADMINS = '';

  // 2. Run fixtures via real backend services.
  const fixturesScript = path.join(ROOT, 'tests', 'e2e', 'setup-fixtures.cjs');
  log('Seeding fixtures from ' + fixturesScript);
  const fixturesResult = require('child_process').execSync(
    'node ' + fixturesScript,
    { cwd: ROOT, env: process.env, stdio: 'inherit', timeout: 60000 }
  );
  log('Fixtures seeded.');

  // 3. Start backend/server.js on port 3099.
  const serverScript = path.join(ROOT, 'backend', 'server.js');
  log('Starting backend on port ' + BACKEND_PORT);
  backendProc = spawn(process.execPath, [serverScript], {
    cwd: ROOT,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let backendStdout = '';
  let backendStderr = '';
  backendProc.stdout.on('data', d => { backendStdout += d.toString(); });
  backendProc.stderr.on('data', d => { backendStderr += d.toString(); });

  // 4. Wait for /health readiness with a 60s timeout.
  const http = require('http');
  let ready = false;
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      await new Promise((resolve, reject) => {
        const req = http.get(HEALTH_URL, res => {
          if (res.statusCode === 200) resolve();
          else reject(new Error('health status ' + res.statusCode));
        }).on('error', reject);
        req.setTimeout(1000, () => { req.destroy(); reject(new Error('health timeout')); });
      });
      ready = true;
      break;
    } catch (_) {
      if (backendProc && backendProc.exitCode !== null && backendProc.exitCode !== undefined) {
        fail('Backend exited before becoming ready (code=' + backendProc.exitCode + '). Stderr tail:\n' + backendStderr.slice(-2000));
      }
      await new Promise(r => setTimeout(r, 500));
    }
  }
  if (!ready) {
    fail('Backend did not become ready within 60s. Stderr tail:\n' + backendStderr.slice(-3000));
  }
  log('Backend ready on port ' + BACKEND_PORT);

  // 5. Run verify-education-e2e.cjs.
  const verifyScript = path.join(ROOT, 'tests', 'e2e', 'verify-education-e2e.cjs');
  log('Running Education E2E verification: ' + verifyScript);
  let verifyExitCode = 1;
  try {
    const verifyResult = require('child_process').execSync(
      'node ' + verifyScript,
      { cwd: ROOT, env: process.env, stdio: 'inherit', timeout: 180000 }
    );
    verifyExitCode = 0;
  } catch (err) {
    verifyExitCode = err && typeof err.status === 'number' ? err.status : 1;
    log('Education E2E verification exited with code ' + verifyExitCode);
  }

  // 6-8. Cleanup handled by process.on('exit') above.
  process.exit(verifyExitCode);
})().catch(err => {
  log('Unexpected runner error: ' + String(err && err.message ? err.message : err));
  process.exit(1);
});
