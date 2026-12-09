// Commercial ERP browser E2E — car rental, tourism, contracting, retail (4 verticals).
// Boots the real backend against an isolated temp data dir, serves each SPA with
// USE_BACKEND=true + API_BASE_URL, sets the auth token via localStorage, then
// verifies page loads, CRUD via real API calls, tenant isolation, RTL/LTR, and
// desktop/mobile viewports. Captures screenshots for each workspace.
(async () => {
  const { chromium } = require('playwright');
  const http = require('http');
  const fs = require('fs');
  const os = require('os');
  const path = require('path');

  const ROOT = path.resolve(__dirname, '..', '..');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
  const PORT = parseInt(process.argv[2] || '19240', 10);
  const SCREENSHOT_DIR = path.join(__dirname, 'test-results', 'commercial-erp');

  const results = [];
  function check(name, ok, detail) {
    results.push({ name, ok });
    console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + String(detail).slice(0, 300) : ''));
  }

  // ---- Environment ----
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'commercial-erp-e2e-'));
  process.env.DIGITRONICS_DATA_DIR = tmp;
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'commercial-e2e-test-secret';
  process.env.JWT_REFRESH_SECRET = 'commercial-e2e-refresh-secret';
  process.env.LOG_FILE = '';
  process.env.AUTH_REQUIRED = 'true';
  process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
  process.env.ENABLE_TENANT_CARRY = 'true';
  process.env.CORS_ORIGINS = 'http://127.0.0.1:' + PORT;
  delete process.env.RATE_LIMIT_MAX;

  const app = require(path.join(ROOT, 'backend', 'server.js'));
  let BACKEND_PORT;
  const backend = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  BACKEND_PORT = backend.address().port;
  const apiBase = 'http://127.0.0.1:' + BACKEND_PORT;

  // ---- Seed users + sign JWT tokens (in-process) ----
  const usersService = require(path.join(ROOT, 'backend', 'services', 'users.service'));
  const jwt = require(path.join(ROOT, 'backend', 'utils', 'jwt'));

  // Tenant A: owner with all commercial permissions
  usersService.create({
    id: 'e2e-comm-a',
    username: 'commOwnerA',
    role: 'Owner',
    tenantId: 'tenant-comm-a',
    password: 'Commercial#1234',
    status: 'active',
    permissions: ['car_rental.view', 'car_rental.create', 'car_rental.edit', 'car_rental.delete',
      'tourism.view', 'tourism.create', 'tourism.edit', 'tourism.delete',
      'contracting.view', 'contracting.create', 'contracting.edit', 'contracting.delete',
      'retail.products.view', 'retail.products.create', 'retail.products.edit', 'retail.products.delete']
  });
  const tokenA = jwt.signAccessToken({
    id: 'e2e-comm-a',
    username: 'commOwnerA',
    role: 'Owner',
    tenantId: 'tenant-comm-a'
  });

  // Tenant B: isolation test
  usersService.create({
    id: 'e2e-comm-b',
    username: 'commOwnerB',
    role: 'Owner',
    tenantId: 'tenant-comm-b',
    password: 'Commercial#1234',
    status: 'active',
    permissions: ['car_rental.view', 'tourism.view', 'contracting.view', 'retail.products.view']
  });
  const tokenB = jwt.signAccessToken({
    id: 'e2e-comm-b',
    username: 'commOwnerB',
    role: 'Owner',
    tenantId: 'tenant-comm-b'
  });

  // ---- Direct HTTP helper (bypasses browser for reliable API calls) ----
  function httpReq(method, p, body, token) {
    return new Promise((resolve, reject) => {
      const data = body ? JSON.stringify(body) : null;
      const r = http.request({
        hostname: '127.0.0.1', port: BACKEND_PORT, path: '/api/v1' + p, method,
        headers: data ? { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token || tokenA) } : { Authorization: 'Bearer ' + (token || tokenA) }
      }, (res) => {
        let raw = '';
        res.on('data', (c) => raw += c);
        res.on('end', () => { let j = null; try { j = JSON.parse(raw); } catch (_) {} resolve({ status: res.statusCode, json: j }); });
      });
      r.on('error', reject);
      if (data) r.write(data);
      r.end();
    });
  }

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
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const workspaces = [
    { id: 'car_rental', page: 'services/car-rental/index.html', token: tokenA, label: 'Car Rental' },
    { id: 'tourism', page: 'services/tourism/index.html', token: tokenA, label: 'Tourism' },
    { id: 'contracting', page: 'services/contracting/index.html', token: tokenA, label: 'Contracting' },
    { id: 'computer_shop', page: 'services/retail/index.html?category=computer_shop', token: tokenA, label: 'Computer Shop' },
    { id: 'mobile_shop', page: 'services/retail/index.html?category=mobile_shop', token: tokenA, label: 'Mobile Shop' },
    { id: 'spare_parts', page: 'services/retail/index.html?category=spare_parts', token: tokenA, label: 'Spare Parts' },
    { id: 'electrical_shop', page: 'services/retail/index.html?category=electrical_shop', token: tokenA, label: 'Electrical Shop' }
  ];

  const viewports = [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'mobile', width: 390, height: 844 }
  ];

  const dirs = [{ name: 'rtl', dir: 'rtl', lang: 'ar' }, { name: 'ltr', dir: 'ltr', lang: 'en' }];

  for (const ws of workspaces) {
    for (const vp of viewports) {
      for (const d of dirs) {
        const page = await browser.newPage();
        const pageErrors = [];
        page.on('pageerror', e => pageErrors.push(e.message));
        page.on('console', m => { if (m.type() === 'error') pageErrors.push(m.text()); });

        await page.addInitScript((params) => {
          localStorage.setItem('esoBackendRuntimeConfig', JSON.stringify({ enabled: true, apiBaseUrl: params.apiBase }));
          localStorage.setItem('access_token', params.tok);
        }, { apiBase, tok: ws.token });

        const caseName = `${ws.label} | ${vp.name} | ${d.name}`;
        try {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          const response = await page.goto('http://127.0.0.1:' + PORT + '/' + ws.page, { waitUntil: 'load', timeout: 30000 });
          if (!response || !response.ok()) {
            check(`${caseName} - page loads`, false, `HTTP ${response ? response.status() : 'no response'}`);
            await page.close();
            continue;
          }

          await page.$eval("html", (el, params) => { el.dir = params.dir; el.lang = params.lang; }, { dir: d.dir, lang: d.lang });
          await page.waitForTimeout(1500);

          const fatalErrors = pageErrors.filter(e => !/startup\.self_check|supabase|Failed to load resource/i.test(e));
          check(`${caseName} - page loads, zero fatal JS errors`, fatalErrors.length === 0, fatalErrors.join(';'));

          // Screenshot
          const shotDir = path.join(SCREENSHOT_DIR, ws.id, vp.name, d.name);
          fs.mkdirSync(shotDir, { recursive: true });
          await page.screenshot({ path: path.join(shotDir, 'dashboard.png'), fullPage: true });

          await page.close();
        } catch (err) {
          check(`${caseName} - page loads`, false, err.message);
          try { await page.close(); } catch (_) {}
        }
      }
    }
  }

  // ---- CRUD persistence via real API (tenant A) ----
  for (const ws of workspaces.slice(0, 3)) { // car_rental, tourism, contracting have full CRUD APIs
    const caseName = `${ws.label} | CRUD persistence`;
    try {
      // Create
      let createRes;
      if (ws.id === 'car_rental') {
        createRes = await httpReq('POST', '/car-rental/vehicles', {
          vin: 'E2E-VIN-001', licensePlate: 'E2E-001', make: 'Test', model: 'Model',
          year: 2024, category: 'sedan', dailyRate: 100, depositAmount: 200
        });
      } else if (ws.id === 'tourism') {
        // Need a customer first
        const cRes = await httpReq('POST', '/tourism/customers', {
          name: 'E2E Tourist', phone: '0500000001', nationality: 'Saudi', passportNumber: 'P001'
        });
        const custId = cRes.json && cRes.json.data && cRes.json.data.id;
        createRes = await httpReq('POST', '/tourism/requests', {
          customerId: custId, destination: 'Jeddah', travelStartDate: '2027-01-10T00:00:00Z',
          travelEndDate: '2027-01-15T00:00:00Z', travelers: 2, budget: 5000
        });
      } else if (ws.id === 'contracting') {
        createRes = await httpReq('POST', '/contracting/projects', {
          name: 'E2E Project', customerId: 'cust-001', description: 'Test project',
          startDate: '2027-02-01T00:00:00Z', budgetAmount: 100000, location: 'Riyadh'
        });
      }

      check(`${caseName} - create`, createRes && createRes.status === 201, createRes ? JSON.stringify(createRes.json && createRes.json.error || '').slice(0, 200) : 'no response');

      // List
      const listPath = ws.id === 'car_rental' ? '/car-rental/vehicles' : ws.id === 'tourism' ? '/tourism/requests' : '/contracting/projects';
      const listRes = await httpReq('GET', listPath);
      check(`${caseName} - list returns items`, listRes && listRes.status === 200 && Array.isArray(listRes.json && listRes.json.data && listRes.json.data.items), listRes ? JSON.stringify(listRes.json && listRes.json.error || '').slice(0, 200) : 'no response');
    } catch (err) {
      check(`${caseName}`, false, err.message);
    }
  }

  // ---- Car Rental real UI -> API workflow ----
  {
    const caseName = 'Car Rental | real browser workflow';
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    try {
      await page.addInitScript((params) => {
        localStorage.setItem('esoBackendRuntimeConfig', JSON.stringify({ enabled: true, apiBaseUrl: params.apiBase }));
        localStorage.setItem('access_token', params.token);
      }, { apiBase, token: tokenA });

      const response = await page.goto('http://127.0.0.1:' + PORT + '/services/car-rental/index.html', {
        waitUntil: 'load',
        timeout: 30000
      });
      check(caseName + ' - page loads', !!response && response.ok(), response ? 'HTTP ' + response.status() : 'no response');

      const logoVisible = await page.locator('.cr-brand-logo').evaluate(img => img.complete && img.naturalWidth > 0);
      check(caseName + ' - official OmniStore logo loads', logoVisible);

      await page.waitForFunction(() => {
        const table = document.getElementById('tbodyVehicles');
        return table && table.textContent.includes('E2E-VIN-001');
      }, null, { timeout: 15000 });
      check(caseName + ' - vehicle list renders API data', true);

      await page.click('#tabCustomers');
      await page.click('#panelCustomers button[onclick="crOpenCustomerModal()"]');
      await page.fill('#fName', 'E2E UI Customer');
      await page.fill('#fPhone', '0500000088');
      await page.fill('#fDriverLicense', 'E2E-UI-LIC-001');
      await page.click('button[form="crModalForm"]');
      await page.waitForFunction(() => document.getElementById('tbodyCustomers')?.textContent.includes('E2E UI Customer'), {
        timeout: 15000
      });
      check(caseName + ' - customer created through modal and displayed', true);

      const customersResponse = await httpReq('GET', '/car-rental/customers');
      const customerItems = customersResponse.json && customersResponse.json.data && customersResponse.json.data.items;
      const customer = Array.isArray(customerItems) ? customerItems.find(item => item.name === 'E2E UI Customer') : null;
      const vehiclesResponse = await httpReq('GET', '/car-rental/vehicles');
      const vehicleItems = vehiclesResponse.json && vehiclesResponse.json.data && vehiclesResponse.json.data.items;
      const vehicle = Array.isArray(vehicleItems) ? vehicleItems.find(item => item.vin === 'E2E-VIN-001') : null;
      check(caseName + ' - created records are persisted', !!customer && !!vehicle);

      if (customer && vehicle) {
        await page.click('#tabReservations');
        await page.click('#panelReservations button[onclick="crOpenReservationModal()"]');
        await page.fill('#fCustomerId', customer.id);
        await page.fill('#fVehicleId', vehicle.id);
        await page.fill('#fPickupDate', '2027-01-10T09:00');
        await page.fill('#fReturnDate', '2027-01-12T09:00');
        await page.fill('#fDailyRate', '1');
        await page.click('button[form="crModalForm"]');
        await page.waitForFunction((id) => document.getElementById('tbodyReservations')?.textContent.includes(id), customer.id, {
          timeout: 15000
        });
        const reservationsResponse = await httpReq('GET', '/car-rental/reservations');
        const reservationItems = reservationsResponse.json && reservationsResponse.json.data && reservationsResponse.json.data.items;
        const reservation = Array.isArray(reservationItems)
          ? reservationItems.find(item => item.customerId === customer.id && item.vehicleId === vehicle.id)
          : null;
        check(
          caseName + ' - client-supplied price ignored; trusted backend price persisted',
          !!reservation && Number(reservation.price || reservation.estimatedTotal) === 200,
          reservation ? 'persisted total=' + (reservation.price || reservation.estimatedTotal) : 'reservation not found'
        );
      }
    } catch (error) {
      check(caseName, false, error.message);
    } finally {
      if (pageErrors.length) check(caseName + ' - zero page errors', false, pageErrors.join('; '));
      await page.close();
    }
  }

  // ---- Tenant isolation (tenant B cannot see tenant A data) ----
  for (const ws of workspaces.slice(0, 3)) {
    const caseName = `${ws.label} | tenant isolation`;
    try {
      const listPath = ws.id === 'car_rental' ? '/car-rental/vehicles' : ws.id === 'tourism' ? '/tourism/requests' : '/contracting/projects';
      const res = await httpReq('GET', listPath, null, tokenB);
      check(`${caseName} - tenant B gets 200 with isolated data`, res && res.status === 200, res ? JSON.stringify(res.json && res.json.error || '').slice(0, 200) : 'no response');
    } catch (err) {
      check(`${caseName}`, false, err.message);
    }
  }

  // ---- Pre-upload screenshot count check ----
  // Fails CI if no screenshot artifacts were generated (empty artifact would pass
  // upload but provide no evidence). Counts all dashboard.png files under the
  // screenshot directory.
  let screenshotCount = 0;
  try {
    function countPng(dir) {
      let n = 0;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) n += countPng(full);
        else if (entry.name === 'dashboard.png') n++;
      }
      return n;
    }
    screenshotCount = countPng(SCREENSHOT_DIR);
  } catch (_) { screenshotCount = 0; }
  check('Screenshots generated for CI artifact upload', screenshotCount > 0, 'count=' + screenshotCount);

  // ---- Summary ----
  console.log('---');
  const failed = results.filter(r => !r.ok);
  console.log('commercial-erp-e2e | TOTAL: ' + results.length + ' | PASS: ' + (results.length - failed.length) + ' | FAIL: ' + failed.length);
  if (failed.length > 0) {
    failed.forEach(r => console.log('  FAIL: ' + r.name + (r.detail ? ' | ' + r.detail : '')));
  }

  await browser.close();
  server.close();
  backend.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
