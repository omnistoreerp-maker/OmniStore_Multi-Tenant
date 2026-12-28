// PlayStation ERP E2E — full device/pricing/session lifecycle against the real backend.
// Boots backend in-process against an isolated temp data dir, seeds an ERP
// operator (Manager + playstation.manage), serves index.html with
// USE_BACKEND=true + API_BASE_URL pointed at that backend, then drives the
// PlayStation device/pricing/session lifecycle via page.evaluate() calls to
// window.backendApi.playstation.*.* (which carry the access_token from localStorage).
(async () => {
  const { chromium } = require('playwright');
  const http = require('http');
  const fs = require('fs');
  const os = require('os');
  const path = require('path');

  const ROOT = path.resolve(__dirname, '..', '..');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
  const PORT = parseInt(process.argv[2] || '19140', 10);

  const results = [];
  function check(name, ok, detail) {
    results.push({ name, ok });
    console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + String(detail).slice(0, 300) : ''));
  }

  // ---- Environment (must be set before requiring server.js / config) ----
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-e2e-'));
  process.env.DIGITRONICS_DATA_DIR = tmp;
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'ps-e2e-test-secret';
  process.env.JWT_REFRESH_SECRET = 'ps-e2e-refresh-secret-indep';
  process.env.LOG_FILE = '';
  process.env.AUTH_REQUIRED = 'true';
  process.env.ENABLE_BRANCH_ISOLATION = 'true';
  process.env.CORS_ORIGINS = 'http://127.0.0.1:' + PORT;
  delete process.env.RATE_LIMIT_MAX;

  const app = require(path.join(ROOT, 'backend', 'server.js'));

  let BACKEND_PORT;
  const backend = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  BACKEND_PORT = backend.address().port;
  const apiBase = 'http://127.0.0.1:' + BACKEND_PORT;

  // ---- Seed ERP operator + sign access token (in-process, same module instance) ----
  const usersService = require(path.join(ROOT, 'backend', 'services', 'users.service'));
  const jwt = require(path.join(ROOT, 'backend', 'utils', 'jwt'));

  usersService.create({
    id: 'e2e-ps-op',
    username: 'psOperator',
    role: 'Manager',
    tenantId: 'tenantA',
    branchId: 'A1',
    password: 'Secret1234',
    status: 'active',
    permissions: ['playstation.manage']
  });

  const token = jwt.signAccessToken({
    id: 'e2e-ps-op',
    username: 'psOperator',
    role: 'Manager',
    tenantId: 'tenantA'
  });

  // ---- Serve frontend ----
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const file = path.join(ROOT, p);
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(PORT, r));

  // ---- Browser ----
  const browser = await chromium.launch();
  const page = await browser.newPage();

  // Set backend config + auth token BEFORE page loads (addInitScript runs before any page script)
  await page.addInitScript((params) => {
    localStorage.setItem('esoBackendRuntimeConfig', JSON.stringify(params.cfg));
    localStorage.setItem('access_token', params.tok);
  }, { cfg: { enabled: true, apiBaseUrl: apiBase }, tok: token });

  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'load' });
  await page.waitForTimeout(3000);

  const fatalErrors = errors.filter(e => !/startup\.self_check|supabase|Failed to load resource/i.test(e));
  check('Page loads with zero fatal JS errors', fatalErrors.length === 0, fatalErrors.join(';'));
  check('USE_BACKEND=true', await page.evaluate(() => USE_BACKEND === true));
  check('API_BASE_URL points at backend', await page.evaluate(() => !!API_BASE_URL && API_BASE_URL.indexOf('127.0.0.1') >= 0));

  let deviceId;
  let sessionId;

  // ---- 1. Create device ----
  const deviceResult = await page.evaluate(async () => {
    const res = await backendApi.playstation.devices.create({
      platform: 'ps5',
      model: 'PS5 Slim',
      display_name: 'E2E Console',
      network_address: '192.168.1.200'
    });
    return res;
  });
  check('Create device -> success', deviceResult && deviceResult.success === true, JSON.stringify(deviceResult));
  deviceId = deviceResult && deviceResult.data && deviceResult.data.id && String(deviceResult.data.id);
  check('Device id returned', !!deviceId, deviceId || '(none)');

  // ---- 2. Create pricing ----
  const pricingResult = await page.evaluate(async () => {
    const res = await backendApi.playstation.pricing.create({
      name: 'E2E Pricing',
      rate_per_minute: 0.5,
      minimum_minutes: 15,
      rounding_minutes: 5,
      platform: 'ps5'
    });
    return res;
  });
  check('Create pricing -> success', pricingResult && pricingResult.success === true, JSON.stringify(pricingResult));

  // ---- 3. Create session (pending) ----
  const sessionResult = await page.evaluate(async ({ did }) => {
    const res = await backendApi.playstation.sessions.create({
      customer_id: 'cust-e2e-walkin',
      device_id: did,
      duration_minutes: 60
    });
    return res;
  }, { did: deviceId });
  check('Create session -> pending', sessionResult && sessionResult.success === true && sessionResult.data && sessionResult.data.status === 'pending', JSON.stringify(sessionResult));
  sessionId = sessionResult && sessionResult.data && String(sessionResult.data.id);
  check('Session id returned', !!sessionId, sessionId || '(none)');

  // ---- 4. Start session -> active ----
  const startResult = await page.evaluate(async ({ sid }) => {
    const res = await backendApi.playstation.sessions.start(sid);
    return res;
  }, { sid: sessionId });
  check('Start session -> active', startResult && startResult.success === true && startResult.data && startResult.data.session && startResult.data.session.status === 'active', JSON.stringify(startResult));

  // ---- 5. Pause session -> paused ----
  const pauseResult = await page.evaluate(async ({ sid }) => {
    const res = await backendApi.playstation.sessions.pause(sid);
    return res;
  }, { sid: sessionId });
  check('Pause session -> paused', pauseResult && pauseResult.success === true && pauseResult.data && pauseResult.data.session && pauseResult.data.session.status === 'paused', JSON.stringify(pauseResult));

  // ---- 6. Resume session -> active ----
  const resumeResult = await page.evaluate(async ({ sid }) => {
    const res = await backendApi.playstation.sessions.resume(sid);
    return res;
  }, { sid: sessionId });
  check('Resume session -> active', resumeResult && resumeResult.success === true && resumeResult.data && resumeResult.data.session && resumeResult.data.session.status === 'active', JSON.stringify(resumeResult));

  // ---- 7. Extend session ----
  const extendResult = await page.evaluate(async ({ sid }) => {
    const res = await backendApi.playstation.sessions.extend(sid, { additionalMinutes: 30 });
    return res;
  }, { sid: sessionId });
  check('Extend session -> ok', extendResult && extendResult.success === true, JSON.stringify(extendResult));

  // ---- 8. Stop session -> completed ----
  const stopResult = await page.evaluate(async ({ sid }) => {
    const res = await backendApi.playstation.sessions.stop(sid);
    return res;
  }, { sid: sessionId });
  check('Stop session -> completed', stopResult && stopResult.success === true && stopResult.data && stopResult.data.session && stopResult.data.session.status === 'completed', JSON.stringify(stopResult));
  check('Stop session -> charges computed', stopResult && stopResult.data && stopResult.data.session && Number(stopResult.data.session.charges || 0) > 0, 'charges=' + (stopResult && stopResult.data && stopResult.data.session && stopResult.data.session.charges));

  // ---- 9. Finalize payment (idempotent key) ----
  const idemKey = 'idem-e2e-' + sessionId;
  const payResult = await page.evaluate(async ({ sid, key }) => {
    const res = await backendApi.playstation.sessions.finalizePayment(sid, key);
    return res;
  }, { sid: sessionId, key: idemKey });
  check('Finalize payment -> success', payResult && payResult.success === true && payResult.data && payResult.data.recovery_required === false, JSON.stringify(payResult));
  check('Finalize payment -> saleId present', payResult && payResult.data && !!payResult.data.saleId, String(payResult && payResult.data && payResult.data.saleId));
  check('Finalize payment -> treasuryEntryId present', payResult && payResult.data && !!payResult.data.treasuryEntryId, String(payResult && payResult.data && payResult.data.treasuryEntryId));

  // ---- 10. Repeat finalize with same key -> idempotent ----
  const payRepeat = await page.evaluate(async ({ sid, key }) => {
    const res = await backendApi.playstation.sessions.finalizePayment(sid, key);
    return res;
  }, { sid: sessionId, key: idemKey });
  check('Repeat finalize (same key) -> idempotent', payRepeat && payRepeat.success === true && payRepeat.data && (payRepeat.data.idempotent === true || payRepeat.data.recovery_required === true), JSON.stringify(payRepeat));

  // ---- 11. Finalize with different key -> 409 ----
  const payConflict = await page.evaluate(async ({ sid }) => {
    const res = await backendApi.playstation.sessions.finalizePayment(sid, 'different-key-' + sid);
    return res;
  }, { sid: sessionId });
  check('Finalize (different key) -> 409 conflict', payConflict && payConflict.success === false && payConflict.statusCode === 409, JSON.stringify(payConflict));

  console.log('---');
  const failed = results.filter(r => !r.ok);
  console.log('playstation-erp-e2e | TOTAL: ' + results.length + ' | PASS: ' + (results.length - failed.length) + ' | FAIL: ' + failed.length);
  await browser.close();
  server.close();
  backend.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
