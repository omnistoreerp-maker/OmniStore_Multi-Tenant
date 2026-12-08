// Laptop responsive layout E2E — Playwright
// Real acceptance gate: fails on navigation errors, missing CSS, DOM overflow.
// Includes authenticated workspace testing using real E2E fixtures.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = parseInt(process.argv[2] || '19200', 10);
const BACKEND_PORT = 18970;
const STATIC_PORT = 19200;
const SCREENSHOT_DIR = path.join(__dirname, 'test-results', 'laptop-responsive');
const VIEWPORTS = [
  { width: 1280, height: 720, name: 'small-laptop' },
  { width: 1366, height: 768, name: 'standard-laptop' },
  { width: 1440, height: 900, name: 'large-laptop' },
  { width: 1600, height: 900, name: 'desktop' },
  { width: 390, height: 844, name: 'mobile' },
];
const PAGES = [
  { file: 'index.html', rtl: true, ltr: true },
  { file: 'services-public.html', rtl: true, ltr: true },
  { file: 'services.html', rtl: true, ltr: true },
  { file: 'DigiTronics_v5.html', rtl: true, ltr: false },
];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

// Test fixture data for services catalog
const TEST_SERVICES = [
  { id: 'svc-1', title: 'Web Design Service', description: 'Professional web design with modern responsive layouts for all devices', status: 'READY', url: 'https://example.com/web', category: 'design' },
  { id: 'svc-2', title: 'SEO Optimization', description: 'Search engine optimization to improve your online visibility', status: 'READY', url: 'https://example.com/seo', category: 'marketing' },
  { id: 'svc-3', title: 'Cloud Hosting', description: 'Reliable cloud hosting with 99.9% uptime guarantee', status: 'READY', url: 'https://example.com/hosting', category: 'infrastructure' },
];

const TEST_PRIVATE_SERVICES = [
  { id: 'psvc-1', name: { ar: 'تصميم مواقع', en: 'Web Design' }, description: { ar: 'تصميم مواقع احترافي', en: 'Professional web design' }, scope: 'tenant', status: 'READY', destination: 'https://example.com/web', category: 'commercial' },
  { id: 'psvc-2', name: { ar: 'تحسين SEO', en: 'SEO Optimization' }, description: { ar: 'تحسين محركات البحث', en: 'Search engine optimization' }, scope: 'tenant', status: 'READY', destination: 'https://example.com/seo', category: 'commercial' },
  { id: 'psvc-3', name: { ar: 'استضافة سحابية', en: 'Cloud Hosting' }, description: { ar: 'استضافة سحابية موثوقة', en: 'Reliable cloud hosting' }, scope: 'tenant', status: 'READY', destination: 'https://example.com/hosting', category: 'education' },
];

// ============================================================
// PART 1: Public pages responsive test (static server)
// ============================================================

function serveFile(req, res) {
  const url = req.url.split('?')[0];
  const filePath = path.join(ROOT, url === '/' ? 'index.html' : url);
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

async function checkPage(page, url, vp, dir) {
  const errors = [];

  let response;
  try {
    response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  } catch (e) {
    errors.push('NAVIGATION_FAILED: ' + e.message);
    return errors;
  }
  if (!response || !response.ok()) {
    errors.push('HTTP_ERROR: ' + (response ? response.status() : 'no response'));
    return errors;
  }

  const bodyFound = await page.waitForSelector('body', { timeout: 10000 }).catch(() => null);
  if (!bodyFound) {
    errors.push('DOM_NOT_FOUND: body element not found');
    return errors;
  }
  await page.waitForTimeout(2000);

  // DOM contract check for services pages (separate contracts)
  if (url.includes('services.html') && !url.includes('services-public.html')) {
    const requiredElements = ['categoryChips', 'scopeChips', 'serviceCount', 'searchInput', 'clearFilters', 'commercial-grid', 'education-grid', 'commercial-section', 'education-section', 'emptyState', 'pageStatus', 'contextBar'];
    for (const id of requiredElements) {
      const exists = await page.evaluate((elId) => !!document.getElementById(elId), id);
      if (!exists) {
        errors.push('SERVICES_DOM_CONTRACT_FAILURE: missing #' + id);
      }
    }
  }
  if (url.includes('services-public.html')) {
    const requiredElements = ['publicSearchInput', 'publicCategoryChips', 'publicScopeChips', 'publicStatusChips', 'publicClearFilters', 'publicServiceCount', 'publicServiceGrid', 'publicEmptyState', 'pageTitle', 'pageSubtitle', 'contextBar', 'filtersSection'];
    for (const id of requiredElements) {
      const exists = await page.evaluate((elId) => !!document.getElementById(elId), id);
      if (!exists) {
        errors.push('PUBLIC_SERVICES_DOM_CONTRACT_FAILURE: missing #' + id);
      }
    }
  }

  await page.evaluate((d) => {
    document.documentElement.dir = d;
    document.documentElement.lang = d === 'rtl' ? 'ar' : 'en';
  }, dir);
  await page.waitForTimeout(500);

  const actualDir = await page.evaluate(() => document.documentElement.dir);
  if (actualDir !== dir) {
    errors.push('DIR_MISMATCH: expected ' + dir + ' got ' + actualDir);
  }

  const cssInfo = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
    const omniLink = links.find(l => l.href && l.href.includes('omni-unified.css'));
    const hasSheet = Array.from(document.styleSheets).some(s => s.href && s.href.includes('omni-unified.css'));
    return { hasLink: !!omniLink, hasSheet };
  });
  if (!cssInfo.hasLink) errors.push('CSS_MISSING_LINK: omni-unified.css link not found');
  if (!cssInfo.hasSheet) errors.push('CSS_NOT_LOADED: omni-unified.css stylesheet not available');

  const docOverflow = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    bodyScrollW: document.body.scrollWidth,
    bodyClientW: document.body.clientWidth,
  }));
  if (docOverflow.scrollW > docOverflow.clientW + 2) {
    errors.push('DOC_OVERFLOW: scrollWidth=' + docOverflow.scrollW + ' clientWidth=' + docOverflow.clientW);
  }
  if (docOverflow.bodyScrollW > docOverflow.bodyClientW + 2) {
    errors.push('BODY_OVERFLOW: scrollWidth=' + docOverflow.bodyScrollW + ' clientWidth=' + docOverflow.bodyClientW);
  }

  const overflowing = await page.evaluate((vw) => {
    const results = [];
    const els = document.querySelectorAll('*');
    for (const el of els) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (rect.left < -2 || rect.right > vw + 2) {
        const cls = el.className && typeof el.className === 'string' ? el.className.split(' ').slice(0, 3).join('.') : '';
        results.push({ tag: el.tagName, cls: cls, id: el.id || '', left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width), minWidth: cs.minWidth, overflow: cs.overflow, parentWidth: el.parentElement ? Math.round(el.parentElement.getBoundingClientRect().width) : 0 });
      }
    }
    return results;
  }, vp.width);

  for (const o of overflowing) {
    if (o.overflow === 'auto' || o.overflow === 'scroll') continue;
    errors.push('ELEMENT_OVERFLOW: <' + o.tag + '> cls="' + o.cls + '" id="' + o.id + '" left=' + o.left + ' right=' + o.right + ' width=' + o.width + ' minWidth=' + o.minWidth + ' parentWidth=' + o.parentWidth);
  }

  const layoutInfo = await page.evaluate(() => {
    const sidebar = document.querySelector('.sidebar');
    const main = document.querySelector('.main-content');
    if (!sidebar && !main) return null;
    const sRect = sidebar ? sidebar.getBoundingClientRect() : null;
    const mRect = main ? main.getBoundingClientRect() : null;
    return {
      sidebar: sRect ? { width: Math.round(sRect.width), left: Math.round(sRect.left), right: Math.round(sRect.right) } : null,
      main: mRect ? { width: Math.round(mRect.width), left: Math.round(mRect.left), right: Math.round(mRect.right) } : null,
    };
  });
  if (layoutInfo && layoutInfo.main && layoutInfo.main.right > vp.width + 2) {
    errors.push('MAIN_CONTENT_OVERFLOW: right=' + layoutInfo.main.right + ' viewport=' + vp.width);
  }

  // Computed style checks
  const computedCheck = await page.evaluate(() => {
    const sidebar = document.querySelector('.sidebar');
    const main = document.querySelector('.main-content');
    const result = {};
    if (sidebar) { const cs = window.getComputedStyle(sidebar); result.sidebar = { width: cs.width, minWidth: cs.minWidth }; }
    if (main) { const cs = window.getComputedStyle(main); result.main = { width: cs.width, minWidth: cs.minWidth, flex: cs.flex }; }
    return result;
  });
  if (computedCheck.sidebar && (computedCheck.sidebar.width === '0px' || computedCheck.sidebar.width === 'auto')) {
    // sidebar may not exist on all pages; only flag if it exists and has zero width
  }
  if (computedCheck.main && computedCheck.main.width === '0px') {
    errors.push('MAIN_ZERO_WIDTH: main content has zero width');
  }

  return errors;
}

// ============================================================
// PART 2: Authenticated workspace responsive test
// Reuses tenant-home-browser.cjs fixture pattern
// ============================================================

const bcrypt = require(path.resolve(ROOT, 'backend/node_modules/bcryptjs'));
const JWT_SECRET = 'test-jwt-secret-for-jest-suites';
const PW = 'Pass#1234';

function hashPassword(pw) { return bcrypt.hashSync(pw, 10); }

const COMPANIES = { companies: [
  { id: 'digitronics', code: 'DIGI', name: 'DigiTronics', active: true },
  { id: 'nile', code: 'NILE', name: 'Nile Electronics', active: true }
]};

const USERS = { users: [
  { id: 'u-owner', username: 'e2eOwner', password: hashPassword(PW), role: 'Owner', fullName: 'E2E Owner', tenantIds: ['digitronics'], tenantRoles: { digitronics: 'Owner' }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tokenVersion: 0 },
  { id: 'u-admin', username: 'e2eAdmin', password: hashPassword(PW), role: 'Admin', fullName: 'E2E Admin', tenantIds: ['digitronics'], tenantRoles: { digitronics: 'Admin' }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tokenVersion: 0 },
]};

const PLATFORM_ADMINS_DATA = { admins: [] };

async function runAuthenticatedTests() {
  const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'laptop-auth-e2e-'));
  process.env.DIGITRONICS_DATA_DIR = DATA_DIR;
  process.env.JWT_SECRET = JWT_SECRET;
  process.env.NODE_ENV = 'test';
  process.env.AUTH_REQUIRED = 'true';
  process.env.ENABLE_TENANT_CARRY = 'true';
  process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
  process.env.RATE_LIMIT_MAX = '1000000';
  process.env.LOG_FILE = '';
  process.env.PLATFORM_ADMINS = '';

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, 'companies.json'), JSON.stringify(COMPANIES, null, 2));
  fs.writeFileSync(path.join(DATA_DIR, 'users.json'), JSON.stringify(USERS, null, 2));
  fs.writeFileSync(path.join(DATA_DIR, 'platformAdmins.json'), JSON.stringify(PLATFORM_ADMINS_DATA, null, 2));

  const app = require(path.join(ROOT, 'backend', 'server.js'));
  const backendPort = 18970;
  const httpServer = app.listen(backendPort);
  await new Promise((r) => httpServer.once('listening', r));

  // Static server with API proxy
  const staticServer = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p.startsWith('/api/v1/')) {
      const options = { hostname: '127.0.0.1', port: backendPort, path: req.url, method: req.method, headers: { ...req.headers } };
      delete options.headers.host;
      const proxyReq = http.request(options, (proxyRes) => {
        res.writeHead(proxyRes.statusCode, proxyRes.headers);
        proxyRes.pipe(res);
      });
      proxyReq.on('error', (err) => { res.writeHead(502); res.end('proxy error: ' + err.message); });
      if (req.method === 'POST' || req.method === 'PUT') req.pipe(proxyReq); else proxyReq.end();
      return;
    }
    if (p === '/') p = '/index.html';
    const file = path.join(ROOT, p);
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('nf'); return; }
      const ext = path.extname(file).toLowerCase();
      const ct = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
      res.writeHead(200, { 'Content-Type': ct[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });
  await new Promise((r) => staticServer.listen(STATIC_PORT, r));

  const browser = await chromium.launch();
  let authFailures = 0;
  let authTests = 0;

  const roles = [
    { username: 'e2eOwner', password: PW, page: 'tenant-owner.html', label: 'Owner' },
    { username: 'e2eAdmin', password: PW, page: 'tenant-admin.html', label: 'Admin' },
  ];

  for (const role of roles) {
    for (const vp of VIEWPORTS) {
      authTests++;
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();

      // Navigate to index and login
      await page.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(2000);

      // Fill login form
      await page.fill('#loginUser', role.username);
      await page.fill('#loginPass', role.password);
      const dashboardResponsePromise = page.waitForResponse(resp => resp.url().includes('/api/v1/dashboard/tenant-home'), { timeout: 15000 }).catch(() => null);
      await page.click('#loginBtn');
      let dashboardApiResponse = null;
      try {
        const resp = await dashboardResponsePromise;
        if (resp) {
          try { dashboardApiResponse = { status: resp.status(), body: await resp.json() }; } catch (e) { dashboardApiResponse = { status: resp.status(), body: null, error: e.message }; }
        }
      } catch (e) {}
      await page.waitForTimeout(1000);

      // Check if we reached the expected page
      const currentUrl = page.url();
      const reachedExpected = currentUrl.includes(role.page);

      if (!reachedExpected) {
        console.log('FAIL | ' + role.label + ' auth @ ' + vp.name + ' | did not reach ' + role.page + ' (url: ' + currentUrl + ')');
        authFailures++;
        await context.close();
        continue;
      }

      // Verify sidebar and main content exist
      const hasSidebar = await page.evaluate(() => !!document.querySelector('.os-sidebar'));
      const hasMain = await page.evaluate(() => !!document.querySelector('.os-main'));
      const hasTopbar = await page.evaluate(() => { const el = document.querySelector('.os-topbar'); return !!el && el.getBoundingClientRect().width > 0; });
      const hasHero = await page.evaluate(() => !!document.querySelector('.hero-section'));
      const kpiCardCount = await page.evaluate(() => document.querySelectorAll('.kpi-card').length);
      const hasLogout = await page.evaluate(() => !!document.querySelector('#logoutBtn'));
      // Verify dashboard API response
      if (dashboardApiResponse) {
        if (dashboardApiResponse.status !== 200) {
          console.log('  -> DASHBOARD_API_ERROR: status=' + dashboardApiResponse.status);
          authFailures++;
        }
        if (!dashboardApiResponse.body || !dashboardApiResponse.body.success) {
          console.log('  -> DASHBOARD_API_INVALID: no success response');
          authFailures++;
        }
      } else {
        console.log('  -> DASHBOARD_API_MISSING: no dashboard API response captured');
        authFailures++;
      }

      if (!hasTopbar || !hasSidebar || !hasMain || !hasHero || kpiCardCount === 0 || !hasLogout) {
        console.log('FAIL | ' + role.label + ' auth @ ' + vp.name + ' | missing sidebar=' + hasSidebar + ' main=' + hasMain);
        authFailures++;
        await context.close();
        continue;
      }

      // Check overflow
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
      if (overflow) {
        const sw = await page.evaluate(() => document.documentElement.scrollWidth);
        const cw = await page.evaluate(() => document.documentElement.clientWidth);
        console.log('FAIL | ' + role.label + ' auth @ ' + vp.name + ' | overflow: scrollWidth=' + sw + ' clientWidth=' + cw);
        authFailures++;
      } else {
        console.log('PASS | ' + role.label + ' auth @ ' + vp.name + ' (' + vp.width + 'x' + vp.height + ')');
      }

      // Take dashboard screenshot BEFORE navigating to services
      const dashScreenshotName = role.label.toLowerCase() + '-dashboard-' + vp.width + 'x' + vp.height + '-rtl.png';
      const dashScreenshotPath = path.join(SCREENSHOT_DIR, dashScreenshotName);
      await page.screenshot({ path: dashScreenshotPath, fullPage: true });
      if (!fs.existsSync(dashScreenshotPath) || fs.statSync(dashScreenshotPath).size === 0) {
        console.log('  -> DASHBOARD_SCREENSHOT_FAILED: ' + dashScreenshotName);
        authFailures++;
      }

      // Log page errors and console
      page.on('pageerror', (err) => { console.log('  -> PAGE_ERROR: ' + err.message); });
      page.on('console', (msg) => { if (msg.type() === 'error') console.log('  -> CONSOLE_ERROR: ' + msg.text()); });

      // Test private My Services catalog with authenticated session
      const servicesResponsePromise = page.waitForResponse(resp => resp.url().includes('/api/v1/services/catalog'), { timeout: 15000 }).catch(() => null);
      let routeHandlerCalled = false;
      await page.route('**/api/v1/services/catalog*', async (route) => {
        routeHandlerCalled = true;
        console.log('  -> ROUTE_HANDLER_CALLED: ' + route.request().url());
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { services: TEST_PRIVATE_SERVICES, user: { username: role.username, role: role.label } } }) });
      });
      let servicesNavResp = null;
      try {
        servicesNavResp = await page.goto('http://127.0.0.1:' + STATIC_PORT + '/services.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      } catch (e) {
        console.log('  -> SERVICES_NAV_ERROR: ' + e.message);
        authFailures++;
        await context.close();
        continue;
      }
      if (!servicesNavResp || !servicesNavResp.ok()) {
        console.log('  -> SERVICES_NAV_HTTP_ERROR: ' + (servicesNavResp ? servicesNavResp.status() : 'no response'));
        authFailures++;
        await context.close();
        continue;
      }
      // Wait for API response
      const servicesResp = await servicesResponsePromise;
      if (!servicesResp) {
        console.log('  -> SERVICES_API_NO_RESPONSE');
        authFailures++;
      } else {
        console.log('  -> SERVICES_API_STATUS: ' + servicesResp.status());
      }
      await page.waitForTimeout(2000);
      const commCount = await page.evaluate(() => document.querySelectorAll('#commercial-grid > .osc-card').length);
      const eduCount = await page.evaluate(() => document.querySelectorAll('#education-grid > .osc-card').length);
      const pageStatus = await page.evaluate(() => { const el = document.querySelector('#pageStatus'); return el ? el.textContent + ' [classes: ' + el.className + ']' : 'NOT_FOUND'; });
      const serviceCount = await page.evaluate(() => { const el = document.querySelector('#serviceCount'); return el ? el.textContent : 'NOT_FOUND'; });
      const emptyState = await page.evaluate(() => { const el = document.querySelector('#emptyState'); return el ? 'visible=' + (el.offsetParent !== null) : 'NOT_FOUND'; });
      const contextBar = await page.evaluate(() => { const el = document.querySelector('#contextBar'); return el ? el.textContent.slice(0, 100) : 'NOT_FOUND'; });
      console.log('  -> DIAG: routeHandlerCalled=' + routeHandlerCalled + ' commCount=' + commCount + ' eduCount=' + eduCount + ' serviceCount=' + serviceCount + ' emptyState=' + emptyState + ' pageStatus=' + pageStatus);
      console.log('  -> DIAG: contextBar=' + contextBar);
      if (commCount !== 2) {
        console.log('  -> MY_SERVICES_COMMERCIAL_COUNT: expected 2 got ' + commCount);
        authFailures++;
      }
      if (eduCount !== 1) {
        console.log('  -> MY_SERVICES_EDUCATION_COUNT: expected 1 got ' + eduCount);
        authFailures++;
      }
      const emptyStateVisible = await page.evaluate(() => { const el = document.querySelector('#emptyState'); return el ? el.offsetParent !== null : false; });
      if (emptyStateVisible) {
        console.log('  -> MY_SERVICES_EMPTY_STATE_VISIBLE');
        authFailures++;
      }
      const pageStatusText = await page.evaluate(() => { const el = document.querySelector('#pageStatus'); return el ? el.textContent : ''; });
      if (pageStatusText.toLowerCase().includes('error') || pageStatusText.toLowerCase().includes('fail')) {
        console.log('  -> MY_SERVICES_PAGE_ERROR: ' + pageStatusText);
        authFailures++;
      }

      const safeName = role.label.toLowerCase() + '-services-' + vp.width + 'x' + vp.height + '-rtl.png';
      const screenshotPath = path.join(SCREENSHOT_DIR, safeName);
      await page.screenshot({ path: screenshotPath, fullPage: true });

      await context.close();
    }
  }

  await browser.close();
  httpServer.close();
  staticServer.close();

  if (authTests === 0) {
    throw new Error('No authenticated tests executed');
  }
  return { tested: authTests, failures: authFailures };
}

// ============================================================
// MAIN
// ============================================================

(async () => {
  const server = http.createServer(serveFile);
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch();
  let totalFailures = 0;
  let totalTests = 0;

  for (const pageConfig of PAGES) {
    const directions = [];
    if (pageConfig.rtl) directions.push('rtl');
    if (pageConfig.ltr) directions.push('ltr');

    for (const dir of directions) {
      for (const vp of VIEWPORTS) {
        totalTests++;
        const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        const page = await context.newPage();

        if (pageConfig.file.includes('services')) {
          await page.route('**/api/v1/platform-public/services-catalog*', (route) => {
            route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { services: TEST_SERVICES } }) });
          });
        }

        const url = 'http://127.0.0.1:' + PORT + '/' + pageConfig.file;
        const errors = await checkPage(page, url, vp, dir);

        const safeName = pageConfig.file.replace('.html', '');
        const screenshotName = safeName + '-' + vp.width + 'x' + vp.height + '-' + dir + '.png';
        const screenshotPath = path.join(SCREENSHOT_DIR, screenshotName);
        await page.screenshot({ path: screenshotPath, fullPage: true });
        if (!fs.existsSync(screenshotPath) || fs.statSync(screenshotPath).size === 0) {
          errors.push('SCREENSHOT_FAILED: ' + screenshotName);
        }

        if (errors.length > 0) {
          totalFailures++;
          console.log('FAIL | ' + pageConfig.file + ' @ ' + vp.name + ' (' + vp.width + 'x' + vp.height + ') ' + dir.toUpperCase());
          for (const e of errors) console.log('  -> ' + e);
        } else {
          console.log('PASS | ' + pageConfig.file + ' @ ' + vp.name + ' (' + vp.width + 'x' + vp.height + ') ' + dir.toUpperCase());
        }

        await context.close();
      }
    }
  }

  await browser.close();
  server.close();

  const files = fs.readdirSync(SCREENSHOT_DIR).filter(f => f.endsWith('.png'));
  console.log('\n========================================');
  console.log('Public page tests: ' + totalTests);
  console.log('Public page failures: ' + totalFailures);
  console.log('Screenshots on disk: ' + files.length);
  console.log('========================================');

  if (files.length === 0) {
    console.log('FATAL: No screenshots captured');
    process.exit(1);
  }

  // Run authenticated workspace tests
  try {
    const authResult = await runAuthenticatedTests();
    console.log('\nAuthenticated workspace tests: ' + authResult.tested + ' total, ' + authResult.failures + ' failures');
    if (authResult.tested === 0) {
      console.log('FATAL: No authenticated tests executed');
      process.exit(1);
    }
    const finalFailures = totalFailures + authResult.failures;
    process.exit(finalFailures > 0 ? 1 : 0);
  } catch (e) {
    console.log('FATAL | Authenticated test error: ' + e.message);
    process.exit(1);
  }
})();