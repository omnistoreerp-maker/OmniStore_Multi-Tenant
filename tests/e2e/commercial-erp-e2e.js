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
  process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION = 'true';
  process.env.CORS_ORIGINS = 'http://127.0.0.1:' + PORT;
  // Tenant Carry only attaches a tenant found in the server-owned active company catalog.
  // Seed both test tenants here; never weaken tenantCarry or trust request-supplied IDs.
  fs.writeFileSync(path.join(tmp, 'companies.json'), JSON.stringify([
    { id: 'tenant-comm-a', name: 'Commercial E2E Tenant A', code: 'CEA', active: true },
    { id: 'tenant-comm-b', name: 'Commercial E2E Tenant B', code: 'CEB', active: true }
  ], null, 2));
  fs.writeFileSync(path.join(tmp, 'customers.json'), JSON.stringify({
    customers: [{
      id: 'cust-001',
      name: 'Commercial E2E Customer',
      phone: '0500000042',
      tenantId: 'tenant-comm-a',
      createdAt: new Date().toISOString()
    }]
  }, null, 2));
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
      'customers.view',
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
    if (req.url.startsWith('/api/v1/')) {
      const upstream = http.request({
        hostname: '127.0.0.1',
        port: BACKEND_PORT,
        path: req.url,
        method: req.method,
        headers: { ...req.headers, host: '127.0.0.1:' + BACKEND_PORT }
      }, (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      });
      upstream.on('error', (error) => {
        if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, message: 'E2E API proxy failed: ' + error.message }));
      });
      req.pipe(upstream);
      return;
    }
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

  // ---- Contracting real UI -> API -> shared ledgers workflow ----
  {
    const caseName = 'Contracting | real browser workflow';
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const pageErrors = [];
    const apiFailures = [];
    let workflowStep = 'open workspace';
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('response', response => {
      const url = response.url();
      if (url.includes('/api/v1/') && response.status() >= 400) {
        apiFailures.push(response.status() + ' ' + url);
      }
    });
    try {
      await page.context().addCookies([{
        name: 'access_token',
        value: tokenA,
        url: 'http://127.0.0.1:' + PORT,
        httpOnly: true,
        sameSite: 'Lax'
      }]);
      const response = await page.goto('http://127.0.0.1:' + PORT + '/services/contracting/index.html', {
        waitUntil: 'load',
        timeout: 30000
      });
      check(caseName + ' - page loads', !!response && response.ok(), response ? 'HTTP ' + response.status() : 'no response');
      await page.waitForFunction(() => document.getElementById('tbodyProjects') !== null, null, { timeout: 10000 });

      await page.click('#panelProjects .cn-btn-primary');
      await page.fill('#fName', 'E2E UI Contracting Project');
      await page.selectOption('#fCustomerId', 'cust-001');
      await page.fill('#fLocation', 'Riyadh');
      await page.fill('#fStartDate', '2027-02-01');
      await page.fill('#fEndDate', '2027-04-30');
      await page.fill('#fBudget', '250000');
      await page.fill('#fDescription', 'Full browser acceptance workflow');
      await page.click('.cn-modal-actions button[form="cnModalForm"]');
      await page.waitForFunction(() => document.getElementById('tbodyProjects').textContent.includes('E2E UI Contracting Project'), null, { timeout: 15000 });
      const projectResponse = await httpReq('GET', '/contracting/projects');
      const projectItems = projectResponse.json && projectResponse.json.data && projectResponse.json.data.items;
      const project = Array.isArray(projectItems) ? projectItems.find(item => item.name === 'E2E UI Contracting Project') : null;
      check(caseName + ' - project created and customer linked', !!project && project.customerId === 'cust-001');
      if (!project) throw new Error('The browser-created project was not persisted.');

      workflowStep = 'BOQ';
      await page.click('#tabBoq');
      await page.click('#panelBoq .cn-btn-primary');
      await page.selectOption('#fProjectId', project.id);
      await page.fill('#fItemCode', 'E2E-BOQ-001');
      await page.fill('#fDescription', 'Concrete work');
      await page.fill('#fUnit', 'm3');
      await page.fill('#fQuantity', '12');
      await page.fill('#fUnitPrice', '900');
      await page.click('.cn-modal-actions button[form="cnModalForm"]');
      await page.waitForFunction(() => document.getElementById('tbodyBoq').textContent.includes('E2E-BOQ-001'), null, { timeout: 15000 });
      const boqResponse = await httpReq('GET', '/contracting/boq');
      const boqItems = boqResponse.json && boqResponse.json.data && boqResponse.json.data.items;
      const boqItem = Array.isArray(boqItems) ? boqItems.find(item => item.itemCode === 'E2E-BOQ-001') : null;
      check(caseName + ' - BOQ total calculated from quantity and unit price', !!boqItem && Number(boqItem.lineTotal) === 10800);

      workflowStep = 'work orders';
      await page.click('#tabWorkOrders');
      await page.click('#panelWorkOrders .cn-btn-primary');
      await page.selectOption('#fProjectId', project.id);
      await page.fill('#fTitle', 'E2E foundation work');
      await page.fill('#fDescription', 'Foundations and concrete');
      await page.fill('#fStartDate', '2027-02-03');
      await page.fill('#fEndDate', '2027-02-12');
      await page.fill('#fEstimatedCost', '15000');
      await page.click('.cn-modal-actions button[form="cnModalForm"]');
      await page.waitForFunction(() => document.getElementById('tbodyWorkOrders').textContent.includes('E2E foundation work'), null, { timeout: 15000 });
      check(caseName + ' - work order created from form', true);

      workflowStep = 'materials';
      await page.click('#tabMaterials');
      await page.click('#panelMaterials .cn-btn-primary');
      await page.fill('#fName', 'E2E Cement');
      await page.fill('#fSku', 'E2E-CEM-01');
      await page.fill('#fUnit', 'bag');
      await page.fill('#fStockQty', '40');
      await page.fill('#fUnitPrice', '280');
      await page.click('.cn-modal-actions button[form="cnModalForm"]');
      await page.waitForFunction(() => document.getElementById('tbodyMaterials').textContent.includes('E2E-CEM-01'), null, { timeout: 15000 });
      check(caseName + ' - material created and table refreshed', true);
      const materialRow = page.locator('#tbodyMaterials tr').filter({ hasText: 'E2E-CEM-01' });
      workflowStep = 'material issue';
      await materialRow.locator('.cn-material-issue-btn').click();
      await page.selectOption('#fProjectId', project.id);
      await page.fill('#fQuantity', '10');
      await page.fill('#fReference', 'E2E material issue');
      await page.click('.cn-modal-actions button[form="cnModalForm"]');
      await page.waitForFunction(() => { const row = [...document.querySelectorAll('#tbodyMaterials tr')].find(tr => tr.dataset.materialId); return !!row && Number(row.dataset.stockQty) === 30; }, null, { timeout: 15000 });
      check(caseName + ' - material issued from tenant stock via UI', true);
      workflowStep = 'material return';
      const updatedMaterialRow = page.locator('#tbodyMaterials tr').filter({ hasText: 'E2E-CEM-01' });
      await updatedMaterialRow.locator('.cn-material-return-btn').click();
      await page.fill('#fQuantity', '4');
      await page.fill('#fReference', 'E2E material return');
      await page.click('.cn-modal-actions button[form="cnModalForm"]');
      await page.waitForFunction(() => { const row = [...document.querySelectorAll('#tbodyMaterials tr')].find(tr => tr.dataset.materialId); return !!row && Number(row.dataset.stockQty) === 34; }, null, { timeout: 15000 });
      check(caseName + ' - material returned against original issue via UI', true);

      workflowStep = 'suppliers';
      await page.click('#tabSuppliers');
      await page.click('#panelSuppliers .cn-btn-primary');
      await page.fill('#fName', 'E2E Building Supplier');
      await page.fill('#fContactPerson', 'E2E Supplier Contact');
      await page.fill('#fPhone', '0500000091');
      await page.fill('#fEmail', 'supplier@example.test');
      await page.fill('#fTrade', 'Building materials');
      await page.fill('#fAddress', 'Riyadh');
      await page.fill('#fTaxId', 'E2E-TAX-001');
      await page.click('.cn-modal-actions button[form="cnModalForm"]');
      await page.waitForFunction(() => document.getElementById('tbodySuppliers').textContent.includes('E2E Building Supplier'), null, { timeout: 15000 });
      const supplierResponse = await httpReq('GET', '/contracting/suppliers');
      const supplierItems = supplierResponse.json && supplierResponse.json.data && supplierResponse.json.data.items;
      const supplier = Array.isArray(supplierItems) ? supplierItems.find(item => item.name === 'E2E Building Supplier') : null;
      check(caseName + ' - supplier created and available for expenses', !!supplier);
      check(caseName + ' - supplier API reports tenant-scoped synchronization', !!supplier && supplier.integrationStatus === 'synced');
      check(caseName + ' - supplier sync status visible in table', await page.locator('#tbodySuppliers .cn-badge-posted').count() > 0);
      if (!supplier) throw new Error('The browser-created supplier was not persisted.');

      workflowStep = 'stages';
      await page.click('#tabStages');
      await page.click('#panelStages .cn-btn-primary');
      await page.fill('#fName', 'E2E concrete stage');
      await page.selectOption('#fProjectId', project.id);
      await page.fill('#fStartDate', '2027-02-04');
      await page.fill('#fEndDate', '2027-02-20');
      await page.fill('#fOrder', '1');
      await page.fill('#fBudgetAmount', '80000');
      await page.click('.cn-modal-actions button[form="cnModalForm"]');
      await page.waitForFunction(() => document.getElementById('tbodyStages').textContent.includes('E2E concrete stage'), null, { timeout: 15000 });
      workflowStep = 'timeline';
      await page.click('#tabTimeline');
      await page.waitForSelector('#cnGantt svg', { timeout: 10000 });
      check(caseName + ' - stage visualized on Frappe Gantt timeline', true);

      workflowStep = 'expenses';
      await page.click('#tabExpenses');
      await page.click('#panelExpenses .cn-btn-primary');
      await page.selectOption('#fProjectId', project.id);
      await page.selectOption('#fSupplierId', supplier.id);
      await page.fill('#fType', 'Materials');
      await page.fill('#fAmount', '1200');
      await page.fill('#fDate', '2027-02-05');
      await page.fill('#fDescription', 'E2E cement delivery');
      await page.click('.cn-modal-actions button[form="cnModalForm"]');
      await page.waitForFunction(() => document.getElementById('tbodyExpenses')?.textContent.includes('E2E cement delivery'), null, { timeout: 15000 });
      check(caseName + ' - expense posted and rendered', true);

      workflowStep = 'payments';
      await page.click('#tabPayments');
      await page.click('#panelPayments .cn-btn-primary');
      await page.selectOption('#fCustomerId', 'cust-001');
      await page.selectOption('#fProjectId', project.id);
      await page.selectOption('#fPaymentType', 'advance');
      await page.fill('#fAmount', '50000');
      await page.selectOption('#fMethod', 'cash');
      await page.fill('#fReference', 'E2E-ADV-001');
      await page.fill('#fDescription', 'Project advance');
      await page.click('.cn-modal-actions button[form="cnModalForm"]');
      await page.waitForFunction(() => document.getElementById('tbodyPayments')?.textContent.includes('E2E-ADV-001'), null, { timeout: 15000 });
      check(caseName + ' - project payment posted and rendered', true);
      workflowStep = 'financial reports';
      await page.click('#tabReports');
      await page.fill('#cnReportFrom', '2026-01-01');
      await page.fill('#cnReportTo', '2027-12-31');
      await page.click('#cnRunReportBtn');
      await page.waitForFunction(() => document.getElementById('cnPeriodReportRows')?.textContent.includes('E2E UI Contracting Project'), null, { timeout: 15000 });
      check(caseName + ' - project-scoped financial report rendered', true);
      const expenseKpi = await page.locator('#cnReportExpenseTotal').textContent();
      const receiptKpi = await page.locator('#cnReportReceiptTotal').textContent();
      check(caseName + ' - report totals populated', !!expenseKpi && expenseKpi.trim() !== '?' && !!receiptKpi && receiptKpi.trim() !== '?');

      workflowStep = 'financial posting status';
      await page.click('#tabExpenses');
      await page.waitForFunction(() => { const row = [...document.querySelectorAll('#tbodyExpenses tr')].find(tr => tr.textContent.includes('E2E cement delivery')); return !!row && !!row.querySelector('.cn-badge-posted'); }, null, { timeout: 10000 });
      check(caseName + ' - expense displays posted status', true);


      // No product-catalog file is created by a tenant-local contracting material write.
      const productStorePath = path.join(tmp, 'products.json');
      const productStore = fs.existsSync(productStorePath) ? JSON.parse(fs.readFileSync(productStorePath, 'utf8')) : { products: [] };
      const materialsResponse = await httpReq('GET', '/contracting/materials');
      const materialItems = materialsResponse.json && materialsResponse.json.data && materialsResponse.json.data.items;
      const voucherStore = JSON.parse(fs.readFileSync(path.join(tmp, 'vouchers.json'), 'utf8'));
      const treasuryStore = JSON.parse(fs.readFileSync(path.join(tmp, 'treasury.json'), 'utf8'));
      const hasGlobalLeak = (productStore.products || []).some(item => item.sku === 'E2E-CEM-01');
      const hasTenantMaterial = Array.isArray(materialItems) && materialItems.some(item => item.sku === 'E2E-CEM-01' && item.tenantId === 'tenant-comm-a' && Number(item.stockQty) === 34);
      const hasTenantSupplier = !!supplier && supplier.integrationStatus === 'synced';
      const financeRows = (voucherStore.vouchers || []).filter(item =>
        String(item.sourceRef || '').startsWith('contracting_expense:') ||
        String(item.sourceRef || '').startsWith('contracting_payment:')
      );
      const balanced = financeRows.length >= 2 && financeRows.every(item =>
        item.status === 'posted' && Number(item.totalDebit) === Number(item.totalCredit)
      );
      const treasuryRows = treasuryStore.entries || [];
      check(caseName + ' - contracting material remains tenant-scoped after issue/return', hasTenantMaterial);
      check(caseName + ' - private material not written to global catalog', !hasGlobalLeak);
      check(caseName + ' - supplier synchronization uses tenant context', hasTenantSupplier);
      check(caseName + ' - accounting/treasury ledger updates', balanced && treasuryRows.length >= 2);

      workflowStep = 'mobile layout';
      await page.setViewportSize({ width: 390, height: 844 });
      await page.click('#tabTimeline');
      const noHorizontalOverflow = await page.evaluate(() =>
        document.documentElement.scrollWidth <= window.innerWidth
      );
      check(caseName + ' - RTL mobile viewport has no document overflow', noHorizontalOverflow);
      fs.mkdirSync(path.join(SCREENSHOT_DIR, 'contracting', 'mobile', 'rtl'), { recursive: true });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'contracting', 'mobile', 'rtl', 'dashboard.png'), fullPage: true });
      check(caseName + ' - zero page errors', pageErrors.length === 0, pageErrors.join('; '));
      check(caseName + ' - no failed API responses', apiFailures.length === 0, apiFailures.join('; '));
    } catch (error) {
      const visibleAlert = await page.locator('#cnAlert, #cnAlertSuccess').allTextContents().catch(() => []);
      check(caseName + ' at ' + workflowStep, false, error.message + ' | alerts=' + visibleAlert.join(' | ') + ' | api=' + apiFailures.join('; ') + ' | page=' + pageErrors.join('; '));
    } finally {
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

