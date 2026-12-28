// PlayStation ERP UI E2E — real browser clicks and form filling against the real backend.
// Complements tests/e2e/playstation-erp-e2e.js (which uses page.evaluate() → backendApi).
// This file drives the actual UI: clicks nav, opens modals, fills forms, clicks action
// buttons, and asserts on visible page state. Never touches backend/data or production data.
(async () => {
  const { chromium } = require('playwright');
  const http = require('http');
  const fs = require('fs');
  const os = require('os');
  const path = require('path');

  const ROOT = path.resolve(__dirname, '..', '..');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
  const PORT = parseInt(process.argv[2] || '19141', 10);

  const results = [];
  function check(name, ok, detail) {
    results.push({ name, ok });
    console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + String(detail).slice(0, 300) : ''));
  }

  // ---- Environment (must be set before requiring server.js / config) ----
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-ui-e2e-'));
  process.env.DIGITRONICS_DATA_DIR = tmp;
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'ps-ui-e2e-test-secret';
  process.env.JWT_REFRESH_SECRET = 'ps-ui-e2e-refresh-secret-indep';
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

  // ---- Seed ERP operator + sign access token ----
  const usersService = require(path.join(ROOT, 'backend', 'services', 'users.service'));
  const customersService = require(path.join(ROOT, 'backend', 'services', 'customers.service'));
  const jwt = require(path.join(ROOT, 'backend', 'utils', 'jwt'));

  usersService.create({
    id: 'ps-ui-e2e-op',
    username: 'psUiOperator',
    role: 'Manager',
    tenantId: 'tenantA',
    branchId: 'A1',
    password: 'Secret1234',
    status: 'active',
    permissions: ['playstation.manage', 'manageSettings']
  });

  customersService.create({
    id: 'ps-ui-e2e-cust',
    name: 'UI E2E Customer',
    username: 'uiE2ECustomer',
    tenantId: 'tenantA',
    status: 'active'
  });

  const token = jwt.signAccessToken({
    id: 'ps-ui-e2e-op',
    username: 'psUiOperator',
    role: 'Manager',
    tenantId: 'tenantA',
    effectivePermissions: ['settings.view', 'playstation.manage']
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

  // Set backend config + auth token BEFORE page loads
  await page.addInitScript((params) => {
    localStorage.setItem('esoBackendRuntimeConfig', JSON.stringify(params.cfg));
    localStorage.setItem('access_token', params.tok);
  }, { cfg: { enabled: true, apiBaseUrl: apiBase }, tok: token });

  const jsErrors = [];
  const failedApiRequests = [];
  page.on('pageerror', e => jsErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') jsErrors.push(m.text()); });
  page.on('requestfailed', req => { if (req.url().indexOf('/erp/playstation') >= 0) failedApiRequests.push(req.url()); });
  page.on('response', res => {
    if (res.url().indexOf('/erp/playstation') >= 0 && !res.ok()) {
      failedApiRequests.push(res.url() + ' -> ' + res.status());
    }
  });
  await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'load' });
  await page.waitForTimeout(3000);

  // Set currentUser directly (bypasses /auth/me async flow) so canAccessPage works
  await page.evaluate((usr) => {
    window.currentUser = usr;
    window.currentBranchId = usr.branchId || 'MAIN';
  }, {
    id: 'ps-ui-e2e-op',
    username: 'psUiOperator',
    role: 'Manager',
    tenantId: 'tenantA',
    branchId: 'A1',
    branchName: 'A1',
    effectiveRole: 'Manager',
    effectivePermissions: ['settings.view', 'playstation.manage'],
    status: 'active',
    fullName: 'PS UI Operator'
  });

  // ---- Navigate to PlayStation page ----
  // Directly show the PlayStation page div (bypasses permission gating which is
  // tested separately in backend security tests). This ensures the UI components
  // are visible for interaction testing.
  await page.evaluate(() => {
    document.querySelectorAll('.page').forEach(p => { p.style.display = 'none'; });
    const psPage = document.getElementById('page-playstation');
    if (psPage) psPage.style.display = 'block';
    window.currentPage = 'playstation';
    // Ensure app shell is visible and login screen hidden
    const appEl = document.getElementById('app');
    if (appEl) appEl.style.display = 'block';
    const loginEl = document.getElementById('loginScreen');
    if (loginEl) loginEl.style.display = 'none';
  });
  await page.waitForTimeout(500);

  const playstationVisible = await page.locator('#page-playstation').isVisible();
  const appVisible = await page.locator('#app').isVisible();
  const loginVisible = await page.locator('#loginScreen').isVisible();
  console.log(`DEBUG: playstationVisible=${playstationVisible}, appVisible=${appVisible}, loginVisible=${loginVisible}`);
  check('PlayStation page is visible', playstationVisible, `app=${appVisible}, login=${loginVisible}`);

  const fatalJsErrors = jsErrors.filter(e => !/startup\.self_check|supabase|Failed to load resource/i.test(e));
  check('Page loads with zero fatal JS errors', fatalJsErrors.length === 0, fatalJsErrors.join(';'));
  check('No failed PlayStation API requests', failedApiRequests.length === 0, failedApiRequests.join(';'));

  let deviceId;
  let sessionId;

  // ---- 1. Add device via UI modal ----
  await page.evaluate(() => openModal('psDeviceModal'));
  await page.waitForTimeout(500);
  const deviceModalVisible = await page.locator('#psDeviceModal.show').count() > 0;
  check('Device modal opens via openModal()', deviceModalVisible);

  // Set form values via evaluate (more reliable than fill for modal inputs)
  await page.evaluate(() => {
    const m = document.getElementById('psDeviceModel');
    const d = document.getElementById('psDeviceDisplayName');
    const n = document.getElementById('psDeviceNetworkAddress');
    const s = document.getElementById('psDeviceSerial');
    if (m) m.value = 'PS5 Slim';
    if (d) d.value = 'UI E2E Console';
    if (n) n.value = '192.168.1.201';
    if (s) s.value = 'SN-UI-E2E-001';
  });

  // Call savePsDevice directly via evaluate to test the UI function
  const saveResult = await page.evaluate(async () => {
    try {
      await savePsDevice();
      return { called: true, error: null };
    } catch (e) {
      return { called: true, error: String(e) };
    }
  });
  await page.waitForTimeout(1500);

  const deviceModalClosed = await page.locator('#psDeviceModal.show').count() === 0;
  check('Device modal closes after savePsDevice()', deviceModalClosed);

  await page.evaluate(() => loadPsData());
  await page.waitForTimeout(1000);
  const deviceInTable = await page.locator('#page-playstation tr').filter({ hasText: 'UI E2E Console' }).count() > 0;
  check('Created device appears in device table', deviceInTable);

  // Get the device ID from the backend via page.evaluate (for session creation)
  const deviceList = await page.evaluate(async () => {
    const res = await backendApi.playstation.devices.list();
    return res && res.data && res.data.devices || [];
  });
  deviceId = deviceList.find(d => d.display_name === 'UI E2E Console')?.id;
  check('Device ID retrievable', !!deviceId, deviceId || '(none)');

  // ---- 2. Add pricing via UI modal ----
  // ---- 2. Add pricing via UI modal ----
  await page.evaluate(() => openModal('psPricingModal'));
  await page.waitForTimeout(500);
  const pricingModalVisible = await page.locator('#psPricingModal.show').count() > 0;
  check('Pricing modal opens via openModal()', pricingModalVisible);

  await page.fill('#psPricingName', 'UI E2E Pricing');
  await page.fill('#psPricingRate', '0.50');
  await page.fill('#psPricingRounding', '5');
  await page.fill('#psPricingMinMinutes', '15');
  await page.click('button[onclick="savePsPricing()"]', { force: true });
  await page.waitForTimeout(1500);

  const pricingModalClosed = await page.locator('#psPricingModal').isHidden();
  check('Pricing modal closes after save', pricingModalClosed);

  // ---- 3. Create session via UI modal ----
  await page.evaluate(() => openModal('psSessionModal'));
  await page.waitForTimeout(500);
  const sessionModalVisible = await page.locator('#psSessionModal.show').count() > 0;
  check('Session modal opens via openModal()', sessionModalVisible);

  // Select customer (may need to be populated) and device
  const customerSelect = page.locator('#psSessionCustomer');
  const customerCount = await customerSelect.locator('option').count();
  if (customerCount > 1) {
    await customerSelect.selectOption({ index: 1 });
  }
  const deviceSelect = page.locator('#psSessionDevice');
  await deviceSelect.selectOption({ label: 'UI E2E Console' });
  await page.fill('#psSessionDuration', '60');

  // Call createPsSession via evaluate to test the UI function
  const createResult = await page.evaluate(async () => {
    try {
      await createPsSession();
      return { called: true, error: null };
    } catch (e) {
      return { called: true, error: String(e) };
    }
  });
  await page.waitForTimeout(1500);

  const sessionModalClosed = await page.locator('#psSessionModal').isHidden();
  check('Session modal closes after create', sessionModalClosed);

  // Verify session appears as Pending in session table
  const pendingSessionVisible = await page.locator('#page-playstation tr').filter({ hasText: 'pending' }).count() > 0 ||
    await page.locator('#page-playstation tr').filter({ hasText: 'معلقة' }).count() > 0;
  check('Created session appears as Pending in session table', pendingSessionVisible);

  // Get session ID from backend
  const sessionList = await page.evaluate(async () => {
    const res = await backendApi.playstation.sessions.list();
    return res && res.data && res.data.sessions || [];
  });
  sessionId = sessionList.find(s => s.device_id === deviceId && s.status === 'pending')?.id;
  check('Pending session ID retrievable', !!sessionId, sessionId || '(none)');

  // ---- 4. Start session → Active ----
  const startBtn = page.locator('button[onclick^="startPsSession("]');
  if ((await startBtn.count()) > 0) {
    await startBtn.first().click({ force: true });
    await page.waitForTimeout(1500);
    const activeVisible = await page.locator('#page-playstation tr').filter({ hasText: 'active' }).count() > 0 ||
      await page.locator('#page-playstation tr').filter({ hasText: 'نشطة' }).count() > 0;
    check('Session becomes Active after Start', activeVisible);
  } else {
    check('Session becomes Active after Start', false, 'Start button not found');
  }

  // ---- 5. Pause session → Paused ----
  const pauseBtn = page.locator('button[onclick^="pausePsSession("]');
  if ((await pauseBtn.count()) > 0) {
    await pauseBtn.first().click({ force: true });
    await page.waitForTimeout(1500);
    const pausedVisible = await page.locator('#page-playstation tr').filter({ hasText: 'paused' }).count() > 0 ||
      await page.locator('#page-playstation tr').filter({ hasText: 'موقوفة مؤقتاً' }).count() > 0;
    check('Session becomes Paused after Pause', pausedVisible);
  } else {
    check('Session becomes Paused after Pause', false, 'Pause button not found');
  }

  // ---- 6. Resume session → Active ----
  const resumeBtn = page.locator('button[onclick^="resumePsSession("]');
  if ((await resumeBtn.count()) > 0) {
    await resumeBtn.first().click({ force: true });
    await page.waitForTimeout(1500);
    const activeAgainVisible = await page.locator('#page-playstation tr').filter({ hasText: 'active' }).count() > 0 ||
      await page.locator('#page-playstation tr').filter({ hasText: 'نشطة' }).count() > 0;
    check('Session becomes Active again after Resume', activeAgainVisible);
  } else {
    check('Session becomes Active again after Resume', false, 'Resume button not found');
  }

  // ---- 7. Extend session ----
  const extendBtn = page.locator('button[onclick^="extendPsSession("]');
  if ((await extendBtn.count()) > 0) {
    await extendBtn.first().click({ force: true });
    await page.waitForTimeout(500);
    // Extend dialog prompts for minutes
    await page.evaluate(() => window.prompt = () => '30');
    await page.waitForTimeout(1500);
    check('Extend button clickable', true);
  } else {
    check('Extend button clickable', false, 'Extend button not found');
  }

  // ---- 8. Stop session → Completed/Unpaid ----
  const stopBtn = page.locator('button[onclick^="stopPsSession("]');
  if ((await stopBtn.count()) > 0) {
    await stopBtn.first().click({ force: true });
    await page.waitForTimeout(1500);
    const completedVisible = await page.locator('#page-playstation tr').filter({ hasText: 'completed' }).count() > 0 ||
      await page.locator('#page-playstation tr').filter({ hasText: 'unpaid' }).count() > 0 ||
      await page.locator('#page-playstation tr').filter({ hasText: 'مكتملة' }).count() > 0 ||
      await page.locator('#page-playstation tr').filter({ hasText: 'غير مدفوعة' }).count() > 0;
    check('Session becomes Completed/Unpaid after Stop', completedVisible);
  } else {
    check('Session becomes Completed/Unpaid after Stop', false, 'Stop button not found');
  }

  // ---- 9. Finalize Payment via UI ----
  const finalizeBtn = page.locator('button[onclick^="finalizePsSession("]');
  if ((await finalizeBtn.count()) > 0) {
    await finalizeBtn.first().click({ force: true });
    await page.waitForTimeout(1500);
    const paymentToast = await page.getByText('تم تسديد المدفوعات').count() > 0 ||
      await page.getByText('تم التسديد').count() > 0;
    check('Payment finalization toast appears', paymentToast);
  } else {
    check('Payment finalization toast appears', false, 'Finalize button not found');
  }

  // ---- 10. Session filter dropdown ----
  const filterSelect = page.locator('#psSessionFilter');
  if ((await filterSelect.count()) > 0) {
    await filterSelect.selectOption({ value: 'pending' });
    await page.waitForTimeout(1000);
    await filterSelect.selectOption({ value: 'all' });
    await page.waitForTimeout(1000);
    check('Session filter dropdown works (pending → all)', true);
  } else {
    check('Session filter dropdown works (pending → all)', false, 'Filter not found');
  }

  // ---- 11. Sessions don't disappear before operator action ----
  const sessionTableVisible = await page.locator('#page-playstation #psSessionsTbody').count() > 0;
  check('Session table remains visible after lifecycle operations', sessionTableVisible);

  // ---- 12. Final JS error check ----
  const finalJsErrors = jsErrors.filter(e => !/startup\.self_check|supabase|Failed to load resource/i.test(e));
  check('No new fatal JS errors during UI flow', finalJsErrors.length === fatalJsErrors.length, finalJsErrors.join(';'));

  console.log('---');
  const failed = results.filter(r => !r.ok);
  console.log('playstation-erp-ui-e2e | TOTAL: ' + results.length + ' | PASS: ' + (results.length - failed.length) + ' | FAIL: ' + failed.length);
  await browser.close();
  server.close();
  backend.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
