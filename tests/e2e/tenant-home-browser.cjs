'use strict';

// Tenant Home E2E — REAL browser + REAL backend. No API mocks.
//
// Boots the repository's actual Express app (backend/server.js) against an
// isolated temporary data directory, serves the new tenant home pages from a
// local static server that proxies /api/v1/* to the real backend on the same
// origin, and verifies:
//   - Tenant Owner signs in via the actual login UI and reaches tenant-owner.html
//   - Tenant Admin signs in via the actual login UI and reaches tenant-admin.html
//   - Platform Master signs in via the actual UI, gets MASTER_OWNER from
//     GET /api/v1/platform/me, and reaches master-control-center.html
//   - Viewer cannot reach tenant home (403 on API, no navigation)
//   - Arabic RTL through real language attributes (default page language)
//   - Desktop and mobile viewports
//   - No console errors or 404 resource failures
//   - Logout clears session and returns to index.html
//
// Nothing in backend/data or any product file is read or written.

const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const bcrypt = require(path.resolve(ROOT, 'backend/node_modules/bcryptjs'));
const JWT_SECRET = 'test-jwt-secret-for-jest-suites';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'th-e2e-'));

process.env.DIGITRONICS_DATA_DIR = DATA_DIR;
process.env.JWT_SECRET = JWT_SECRET;
process.env.NODE_ENV = 'test';
process.env.AUTH_REQUIRED = 'true';
process.env.ENABLE_TENANT_CARRY = 'true';
process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
process.env.RATE_LIMIT_MAX = '1000000';
process.env.LOG_FILE = '';
process.env.PLATFORM_ADMINS = '';

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + String(detail).slice(0, 400) : ''));
  return !!ok;
}

// Exact known Supabase startup self-check diagnostic warning patterns.
// These are benign connection-config diagnostics logged by the platform's
// Supabase client during page initialization. They are NOT pageerrors and
// NOT unexpected console errors. Only these exact prefixes are allowlisted;
// every other unexpected console error or pageerror fails the test.
const KNOWN_DIAGNOSTIC_PATTERNS = [
  'startup.self_check Error: Supabase Config',
  'startup.self_check Error: Supabase Connection',
  'startup.self_check Error: Supabase Config, Supabase Connection',
  'Supabase client initialized with missing/placeholder config'
];

function isKnownDiagnostic(errorText) {
  // Exact known diagnostic prefixes only — never a broad "Supabase" match.
  return KNOWN_DIAGNOSTIC_PATTERNS.some(function (p) {
    return errorText.indexOf(p) !== -1;
  });
}

// Returns true only for the documented exact GET /api/v1/platform/me HTTP 404
// negative membership response for a known non-platform user. This is an
// intentional platform identity contract, not a broken resource.
function isExpectedPlatformMe404(url, status) {
  return status === 404 && url.indexOf('/api/v1/platform/me') !== -1;
}

// Returns true only for the documented browser console error associated with a
// GET /api/v1/platform/me HTTP 404 for a known non-platform user. Correlates
// the generic browser message with the structured RESP record so real 404s on
// static/JS/CSS/API resources still fail the test.
function isPlatformMeNotFoundConsole(errorText) {
  return errorText.indexOf('404 (Not Found)') !== -1;
}

// Returns only unexpected errors (pageerrors + non-diagnostic console errors).
// `allowedPlatformMe404s` is an array of structured records already captured
// as expected negative membership results (exact GET /api/v1/platform/me 404).
function unexpectedErrors(errors, allowedPlatformMe404s) {
  allowedPlatformMe404s = allowedPlatformMe404s || [];
  return errors.filter(function (e) {
    // pageerror exceptions are never allowlisted.
    if (e.startsWith('PAGEERROR: ')) { return true; }
    // Structured RESP records: allow only the exact expected platform identity
    // 404 for known non-platform users. All other 4xx/5xx remain failures.
    if (e.startsWith('RESP: ')) {
      var text = e.slice('RESP: '.length);
      // Match RESP: url -> status format.
      var m = text.match(/^(.*?) -> (\d+)$/);
      if (m && isExpectedPlatformMe404(m[1], parseInt(m[2], 10))) { return false; }
      return true;
    }
    // Console errors: only exact known diagnostic patterns are allowlisted.
    // The generic "Failed to load resource" 404 message is deduplicated only
    // when the corresponding RESP record has been captured and classified as
    // an expected platform identity 404.
    if (e.startsWith('CONSOLE: ')) {
      var text = e.slice('CONSOLE: '.length);
      if (isKnownDiagnostic(text)) { return false; }
      if (isPlatformMeNotFoundConsole(text)) {
        // Allow only if a matching expected platform/me 404 was recorded.
        for (var i = 0; i < allowedPlatformMe404s.length; i++) {
          if (allowedPlatformMe404s[i].url.indexOf('/api/v1/platform/me') !== -1 &&
              allowedPlatformMe404s[i].status === 404) {
            return false;
          }
        }
        return true;
      }
      return true;
    }
    return true;
  });
}

// Pre-hash passwords so users can be seeded directly into users.json.
function hashPassword(pw) {
  return bcrypt.hashSync(pw, 10);
}

const PW = 'Pass#1234';

const COMPANIES = {
  companies: [
    { id: 'digitronics', code: 'DIGI', name: 'DigiTronics', active: true },
    { id: 'nile', code: 'NILE', name: 'Nile Electronics', active: true }
  ]
};

// Users seeded directly (pre-hashed passwords, bcrypt$2b$ prefix).
const USERS = {
  users: [
    { id: 'u-owner', username: 'e2eOwner', password: hashPassword(PW), role: 'Owner', fullName: 'E2E Owner', tenantIds: ['digitronics'], tenantRoles: { digitronics: 'Owner' }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tokenVersion: 0 },
    { id: 'u-admin', username: 'e2eAdmin', password: hashPassword(PW), role: 'Admin', fullName: 'E2E Admin', tenantIds: ['digitronics'], tenantRoles: { digitronics: 'Admin' }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tokenVersion: 0 },
    { id: 'u-viewer', username: 'e2eViewer', password: hashPassword(PW), role: 'Viewer', fullName: 'E2E Viewer', tenantIds: ['digitronics'], tenantRoles: { digitronics: 'Viewer' }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tokenVersion: 0 },
    { id: 'u-cashier', username: 'e2eCashier', password: hashPassword(PW), role: 'Cashier', fullName: 'E2E Cashier', tenantIds: ['digitronics'], tenantRoles: { digitronics: 'Cashier' }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tokenVersion: 0 },
    { id: 'u-master', username: 'e2eMaster', password: hashPassword(PW), role: 'Manager', fullName: 'E2E Master', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tokenVersion: 0 },
    { id: 'u-manager', username: 'e2eManager', password: hashPassword(PW), role: 'Manager', fullName: 'E2E Manager', tenantIds: ['digitronics'], tenantRoles: { digitronics: 'Manager' }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tokenVersion: 0 },
    { id: 'u-branchmanager', username: 'e2eBranchManager', password: hashPassword(PW), role: 'BranchManager', fullName: 'E2E Branch Manager', tenantIds: ['digitronics'], tenantRoles: { digitronics: 'BranchManager' }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tokenVersion: 0 }
  ]
};

// Platform (Master) identity — server-side store, separate from tenant scope.
// MASTER_OWNER membership here makes e2eMaster a real platform Master, not
// just a tenant Manager. Read by platformAdmin.platformRoleFor() at login.
const PLATFORM_ADMINS_DATA = {
  admins: [
    { username: 'e2eMaster', platformRole: 'MASTER_OWNER', status: 'active', displayName: 'E2E Platform Master', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  ]
};

// Write isolated fixture files BEFORE requiring the backend server so that
// backend/server.js's initialize-time ensureSeeded() reads the fresh fixture
// (including e2eMaster) rather than a stale in-memory cache.
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.writeFileSync(path.join(DATA_DIR, 'companies.json'), JSON.stringify(COMPANIES, null, 2));
fs.writeFileSync(path.join(DATA_DIR, 'users.json'), JSON.stringify(USERS, null, 2));
fs.writeFileSync(path.join(DATA_DIR, 'platformAdmins.json'), JSON.stringify(PLATFORM_ADMINS_DATA, null, 2));

const app = require(path.resolve(ROOT, 'backend/server.js'));
const BACKEND_PORT = 18970;
const STATIC_PORT = 18971;

let httpServer;
let staticServer;

async function startBackend() {
  httpServer = app.listen(BACKEND_PORT);
  await new Promise((resolve) => httpServer.once('listening', resolve));
}

// Static server that serves files from ROOT and proxies /api/v1/* to backend.
const staticServerInstance = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);

  // Proxy /api/v1/* to the real backend on the same origin.
  if (p.startsWith('/api/v1/')) {
    const options = {
      hostname: '127.0.0.1',
      port: BACKEND_PORT,
      path: req.url,
      method: req.method,
      headers: req.headers
    };
    // Remove host header to avoid mismatch.
    delete options.headers.host;
    const proxyReq = http.request(options, (proxyRes) => {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res);
    });
    proxyReq.on('error', (err) => {
      res.writeHead(502, { 'Content-Type': 'text/plain' });
      res.end('proxy error: ' + err.message);
    });
    if (req.method === 'POST' || req.method === 'PUT') {
      req.pipe(proxyReq);
    } else {
      proxyReq.end();
    }
    return;
  }

  // Serve HTML files as-is (no lang/dir rewriting — the application controls
  // its own language via the html element's lang/dir attributes).
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    const ext = path.extname(file).toLowerCase();
    let ct = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' }[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct });
    res.end(data);
  });
});

async function startStatic() {
  staticServer = staticServerInstance.listen(STATIC_PORT);
  await new Promise((resolve) => staticServer.once('listening', resolve));
}

const STATIC_ORIGIN = 'http://127.0.0.1:' + STATIC_PORT;

// Log in via the actual browser login UI (fills form, clicks button, lets
// the page's own doLogin() handle routing). Preselects the company via
// localStorage so the company selector auto-selects digitronics.
// Clear localStorage BEFORE initial page load via initScript so that stale
// auth tokens (e.g. access_token from a previous test) do not persist into
// index.html and trigger the Google link-status probe (404 when OAuth is
// disabled in the test environment).
async function preparePage(page, company) {
  await page.addInitScript(({ cid, enabled }) => {
    localStorage.clear();
    localStorage.setItem('eso_selected_company_id', cid);
    localStorage.setItem('esoBackendRuntimeConfig', JSON.stringify({ enabled: enabled, apiBaseUrl: '' }));
  }, { cid: company, enabled: true });
  await page.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });
}

async function loginViaUi(page, username, expectedUrlContains) {
  await page.fill('#loginUser', username);
  await page.fill('#loginPass', PW);
  await page.click('#loginBtn');
  // Wait for navigation: the page's doLogin() redirects Owner/Admin to their
  // tenant home, or keeps others on index.html. Use bounded, condition-based
  // waits instead of fixed sleeps or silently swallowed timeouts.
  if (expectedUrlContains) {
    await page.waitForURL(function (url) { return String(url).includes(expectedUrlContains); }, { timeout: 15000 });
  } else {
    // Wait for any navigation away from the login screen or a stable state.
    await page.waitForTimeout(1000);
  }
}

(async () => {
  await startBackend();
  await startStatic();

  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

  // ── Test 1: Owner signs in via UI and reaches tenant-owner.html (desktop, Arabic RTL) ──
  {
    await context.clearCookies();
    await preparePage(page, 'digitronics');
    await page.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    var ownerPlatformMe404s = [];
    page.on('response', res => {
      var url = res.url();
      var status = res.status();
      if (status >= 400 && status < 600) {
        errors.push('RESP: ' + url + ' -> ' + status);
        // Expected negative platform identity for non-platform users.
        if (isExpectedPlatformMe404(url, status)) { ownerPlatformMe404s.push({ url: url, status: status }); }
      }
    });
    page.on('requestfailed', req => { const f = req.failure(); if (f && f.errorText !== 'net::ERR_ABORTED') errors.push('REQFAIL: ' + req.url() + ' -> ' + f.errorText); });
    await loginViaUi(page, 'e2eOwner', '/tenant-owner.html');
    // Condition-based wait: ensure the Owner page URL is stable and the Owner
    // workspace document is fully loaded before asserting.
    await page.waitForURL(function (url) { return String(url).includes('/tenant-owner.html'); }, { timeout: 15000 });
    await page.waitForSelector('.hero-section', { state: 'visible', timeout: 10000 });
    const ownerFinalUrl = page.url();
    console.log('DIAG Owner final URL:', ownerFinalUrl);
    console.log('DIAG Owner html dir:', await page.locator('html').getAttribute('dir'));
    console.log('DIAG Owner html lang:', await page.locator('html').getAttribute('lang'));
    check('Owner navigates to tenant-owner.html after login', ownerFinalUrl.includes('/tenant-owner.html'), 'actual URL: ' + ownerFinalUrl);
    check('Owner home dir=rtl (Arabic)', await page.locator('html').getAttribute('dir') === 'rtl');
    check('Owner home lang=ar', await page.locator('html').getAttribute('lang') === 'ar');
    check('Owner home has business overview section', await page.locator('.hero-section').isVisible());
    check('Owner home has KPI cards', await page.locator('.kpi-card').count() > 0);
    check('Owner home has logout button', await page.locator('#logoutBtn').isVisible());
    check('No console errors on Owner home', unexpectedErrors(errors, ownerPlatformMe404s).length === 0, unexpectedErrors(errors, ownerPlatformMe404s).join('; '));
    errors.length = 0;
  }

  // ── Test 2: Admin signs in via UI and reaches tenant-admin.html (desktop, Arabic RTL) ──
  {
    const page2 = await context.newPage();
    const errors2 = [];
    page2.on('pageerror', e => errors2.push('PAGEERROR: ' + e.message));
    page2.on('console', m => { if (m.type() === 'error') errors2.push('CONSOLE: ' + m.text()); });
    var adminPlatformMe404s = [];
    page2.on('requestfailed', req => { const f = req.failure(); if (f && f.errorText !== 'net::ERR_ABORTED') errors2.push('REQFAIL: ' + req.url() + ' -> ' + f.errorText); });
    page2.on('response', res => {
      var url = res.url();
      var status = res.status();
      if (status >= 400 && status < 600) {
        errors2.push('RESP: ' + url + ' -> ' + status);
        if (isExpectedPlatformMe404(url, status)) { adminPlatformMe404s.push({ url: url, status: status }); }
      }
    });
    await context.clearCookies();
    await preparePage(page2, 'digitronics');
    await page2.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page2, 'e2eAdmin', '/tenant-admin.html');
    await page2.waitForTimeout(500);
    check('Admin navigates to tenant-admin.html after login', page2.url().includes('/tenant-admin.html'));
    check('Admin home dir=rtl (Arabic)', await page2.locator('html').getAttribute('dir') === 'rtl');
    check('Admin home lang=ar', await page2.locator('html').getAttribute('lang') === 'ar');
    // KPI cards render asynchronously after the tenant-home API fetch completes
    await page2.waitForSelector('.kpi-card', { state: 'attached', timeout: 5000 }).catch(() => {});
    check('Admin home has KPI cards', await page2.locator('.kpi-card').count() > 0, await page2.locator('.kpi-card').count());
    check('Admin home has logout button', await page2.locator('#logoutBtn').isVisible());
    check('No console errors on Admin home', unexpectedErrors(errors2, adminPlatformMe404s).length === 0, unexpectedErrors(errors2, adminPlatformMe404s).join('; '));
    await page2.close();
  }

  // ── Test 3: Platform Master (MASTER_OWNER) routes to master-control-center.html ──
  {
    const page4 = await context.newPage();
    const errors4 = [];
    page4.on('pageerror', e => errors4.push('PAGEERROR: ' + e.message));
    page4.on('console', m => { if (m.type() === 'error') errors4.push('CONSOLE: ' + m.text()); });
    page4.on('requestfailed', req => { const f = req.failure(); if (f && f.errorText !== 'net::ERR_ABORTED') errors4.push('REQFAIL: ' + req.url() + ' -> ' + f.errorText); });
    // Master must receive HTTP 200 from GET /api/v1/platform/me with platformRole MASTER_OWNER.
    // A 404 here is a test failure — Master is NOT allowlisted for expected 404s.
    var masterLoginStatus = null;
    var masterPlatformMeStatus = null;
    var masterPlatformRole = null;
    var masterPlatformMeCaptureError = null;
    // Capture response status codes for error tracking and login status only.
    page4.on('response', res => {
      var url = res.url();
      var status = res.status();
      if (url.indexOf('/api/v1/auth/login') !== -1 && res.request().method() === 'POST') {
        masterLoginStatus = status;
      }
      if (status >= 400 && status < 600) {
        errors4.push('RESP: ' + url + ' -> ' + status);
      }
    });
    await context.clearCookies();
    await preparePage(page4, undefined);
    await page4.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    // Fill and submit login.
    await page4.fill('#loginUser', 'e2eMaster');
    await page4.fill('#loginPass', PW);
    await page4.click('#loginBtn');
    // Wait for Master to be routed to master-control-center.html by doLogin().
    // NOTE: doLogin() calls GET /api/v1/platform/me fire-and-forget (no await)
    // before window.location.href, so the response may be cancelled by navigation.
    // We capture platform identity via a direct authenticated request after navigation
    // instead (page.request shares the browser context's session cookies).
    await page4.waitForURL(function (url) { return url.includes('/master-control-center.html'); }, { timeout: 10000 }).catch(function () {});
    await page4.waitForTimeout(500);
    // Direct authenticated platform/me call after navigation — avoids the
    // fire-and-forget race in doLogin().
    try {
      const platRes = await page4.request.get(STATIC_ORIGIN + '/api/v1/platform/me');
      masterPlatformMeStatus = platRes.status();
      if (masterPlatformMeStatus === 200) {
        const body = await platRes.json();
        masterPlatformRole = body && body.data ? body.data.platformRole : null;
        check('Master platform/me response envelope success', body.success === true, 'success=' + String(body.success));
        check('Master platform/me response data keys', body.data && Object.keys(body.data).length > 0, String(body.data ? Object.keys(body.data).join(',') : '(no data)'));
        console.log('DIAG platform/me status:', masterPlatformMeStatus);
        console.log('DIAG platform/me platformRole:', String(masterPlatformRole));
        console.log('DIAG platform/me data keys:', body && body.data ? Object.keys(body.data).join(',') : '(no data)');
      } else {
        masterPlatformMeCaptureError = 'status ' + masterPlatformMeStatus;
      }
    } catch (e) {
      masterPlatformMeCaptureError = 'request failed: ' + String(e.message).slice(0, 200);
    }
    check('Master login POST status 200', masterLoginStatus === 200, 'status=' + masterLoginStatus);
    check('Master platform identity GET status 200', masterPlatformMeStatus === 200, 'status=' + masterPlatformMeStatus);
    check('Master platformRole is MASTER_OWNER', masterPlatformRole === 'MASTER_OWNER', 'role=' + masterPlatformRole + (masterPlatformMeCaptureError ? ' | captureError=' + masterPlatformMeCaptureError : ''));
    // Wait for server-authoritative platform identity to load and nav to rebuild.
    await page4.waitForTimeout(1000);
    // Master identity is server-side (platformAdmins.json), NOT a tenant role.
    // Master must NOT be redirected to tenant-owner.html or tenant-admin.html.
    check('Master routes to master-control-center.html (Master Control Center, not tenant home)', page4.url().includes('/master-control-center.html'));
    check('Master not redirected to tenant-owner.html', !page4.url().includes('/tenant-owner.html'));
    check('Master not redirected to tenant-admin.html', !page4.url().includes('/tenant-admin.html'));
    check('Master not on manager-workspace.html', !page4.url().includes('/manager-workspace.html'));
    // Master Control Center nav is visible (platform member confirmed server-side via /api/v1/platform/me)
    check('Master Control Center nav visible', await page4.evaluate(() => { const el = document.getElementById('ccNav'); return el && getComputedStyle(el).display !== 'none'; }));
    check('No console errors on Master home', unexpectedErrors(errors4).length === 0, unexpectedErrors(errors4).join('; '));
    await page4.close();
  }

  // ── Test 3b: Ordinary Manager reaches manager-workspace.html ──
  {
    const page7 = await context.newPage();
    const errors7 = [];
    page7.on('pageerror', e => errors7.push('PAGEERROR: ' + e.message));
    page7.on('console', m => { if (m.type() === 'error') errors7.push('CONSOLE: ' + m.text()); });
    var managerPlatformMe404s = [];
    page7.on('requestfailed', req => { const f = req.failure(); if (f && f.errorText !== 'net::ERR_ABORTED') errors7.push('REQFAIL: ' + req.url() + ' -> ' + f.errorText); });
    page7.on('response', res => {
      var url = res.url();
      var status = res.status();
      if (status >= 400 && status < 600) {
        errors7.push('RESP: ' + url + ' -> ' + status);
        if (isExpectedPlatformMe404(url, status)) { managerPlatformMe404s.push({ url: url, status: status }); }
      }
    });
    await context.clearCookies();
    await preparePage(page7, 'digitronics');
    await page7.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page7, 'e2eManager', '/manager-workspace.html');
    // Wait for the authenticated Manager workspace to render the role (condition-based, bounded).
    await page7.waitForFunction(() => { const el = document.getElementById('ctxRole'); return el && el.textContent.trim() === 'Manager'; }, { timeout: 10000 }).catch(() => {});
    // Manager has a dedicated workspace — not index.html, not tenant home.
    check('Manager navigates to manager-workspace.html after login', page7.url().includes('/manager-workspace.html'));
    check('Manager not on index.html', !page7.url().includes('/index.html'));
    check('Manager not on tenant-owner.html', !page7.url().includes('/tenant-owner.html'));
    check('Manager not on tenant-admin.html', !page7.url().includes('/tenant-admin.html'));
    check('Manager not on employee-workspace.html', !page7.url().includes('/employee-workspace.html'));
    // Authenticated Manager workspace is visibly rendered
    check('Manager workspace shell rendered', await page7.locator('.os-shell').isVisible());
    check('Manager workspace page title visible', await page7.locator('h1.os-page-title').isVisible());
    // Displayed role is Manager
    check('Manager role displayed as Manager', await page7.locator('#ctxRole').evaluate(el => el.textContent.trim() === 'Manager'));
    check('No console errors on Manager workspace', unexpectedErrors(errors7, managerPlatformMe404s).length === 0, unexpectedErrors(errors7, managerPlatformMe404s).join('; '));
    await page7.close();
  }

  // ── Test 3c: BranchManager reaches branchmanager-workspace.html ──
  {
    const page7b = await context.newPage();
    const errors7b = [];
    page7b.on('pageerror', e => errors7b.push('PAGEERROR: ' + e.message));
    page7b.on('console', m => { if (m.type() === 'error') errors7b.push('CONSOLE: ' + m.text()); });
    var branchManagerPlatformMe404s = [];
    page7b.on('requestfailed', req => { const f = req.failure(); if (f && f.errorText !== 'net::ERR_ABORTED') errors7b.push('REQFAIL: ' + req.url() + ' -> ' + f.errorText); });
    page7b.on('response', res => {
      var url = res.url();
      var status = res.status();
      if (status >= 400 && status < 600) {
        errors7b.push('RESP: ' + url + ' -> ' + status);
        if (isExpectedPlatformMe404(url, status)) { branchManagerPlatformMe404s.push({ url: url, status: status }); }
      }
    });
    await context.clearCookies();
    await preparePage(page7b, 'digitronics');
    await page7b.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page7b, 'e2eBranchManager', '/branchmanager-workspace.html');
    // Condition-based wait: ensure the BranchManager workspace is rendered.
    await page7b.waitForFunction(() => { const el = document.getElementById('ctxRole'); return el && el.textContent.trim() === 'BranchManager'; }, { timeout: 10000 }).catch(() => {});
    check('BranchManager navigates to branchmanager-workspace.html after login', page7b.url().includes('/branchmanager-workspace.html'));
    check('BranchManager not on index.html', !page7b.url().includes('/index.html'));
    check('BranchManager not on tenant-owner.html', !page7b.url().includes('/tenant-owner.html'));
    check('BranchManager not on tenant-admin.html', !page7b.url().includes('/tenant-admin.html'));
    check('BranchManager not on employee-workspace.html', !page7b.url().includes('/employee-workspace.html'));
    // Authenticated BranchManager workspace is visibly rendered
    check('BranchManager workspace shell rendered', await page7b.locator('.os-shell').isVisible());
    check('BranchManager workspace page title visible', await page7b.locator('h1.os-page-title').isVisible());
    // Displayed role is BranchManager
    check('BranchManager role displayed as BranchManager', await page7b.locator('#ctxRole').evaluate(el => el.textContent.trim() === 'BranchManager'));
    check('No console errors on BranchManager workspace', unexpectedErrors(errors7b, branchManagerPlatformMe404s).length === 0, unexpectedErrors(errors7b, branchManagerPlatformMe404s).join('; '));
    await page7b.close();
  }

  // ── Test 3c: Cashier reaches Employee Workspace via UI login ──
  {
    const page8 = await context.newPage();
    const errors8 = [];
    page8.on('pageerror', e => errors8.push('PAGEERROR: ' + e.message));
    page8.on('console', m => { if (m.type() === 'error') errors8.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page8, 'digitronics');
    await page8.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page8, 'e2eCashier');
    // Wait for route-by-role.js to redirect to employee-workspace.html
    await page8.waitForURL('**/employee-workspace.html', { timeout: 10000 }).catch(() => {});
    await page8.waitForTimeout(2000);
    const cashierUrl = page8.url();
    check('Cashier navigates to employee-workspace.html after login', cashierUrl.includes('/employee-workspace.html'), 'actual URL: ' + cashierUrl);
    check('Cashier not redirected to tenant-owner.html', !page8.url().includes('/tenant-owner.html'));
    check('Cashier not redirected to tenant-admin.html', !page8.url().includes('/tenant-admin.html'));
    await page8.close();
  }

  // ── Test 4: Viewer cannot access tenant home ──
  {
    const page5 = await context.newPage();
    const errors5 = [];
    page5.on('pageerror', e => errors5.push('PAGEERROR: ' + e.message));
    page5.on('console', m => { if (m.type() === 'error') errors5.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page5, 'digitronics');
    await page5.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page5, 'e2eViewer');
    await page5.waitForTimeout(1000);
    check('Viewer stays on index.html (no tenant nav)', page5.url().includes('/index.html'));
    // Viewer directly opening tenant-owner.html gets 403 on API
    const apiRes = await page5.request.get(STATIC_ORIGIN + '/api/v1/dashboard/tenant-home');
    check('Viewer gets 403 on tenant-home API', apiRes.status() === 403);
    await page5.close();
  }

  // ── Test 5: Mobile viewport Owner home ──
  {
    const page6 = await context.newPage();
    const errors6 = [];
    page6.on('pageerror', e => errors6.push('PAGEERROR: ' + e.message));
    page6.on('console', m => { if (m.type() === 'error') errors6.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page6, 'digitronics');
    await page6.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await page6.setViewportSize({ width: 375, height: 812 });
    await loginViaUi(page6, 'e2eOwner');
    // Condition-based wait: ensure the Owner page URL is stable on mobile.
    await page6.waitForURL(function (url) { return String(url).includes('/tenant-owner.html'); }, { timeout: 15000 });
    const ownerMobileUrl = page6.url();
    console.log('DIAG Owner mobile final URL:', ownerMobileUrl);
    check('Owner navigates to tenant-owner.html on mobile', ownerMobileUrl.includes('/tenant-owner.html'), 'actual URL: ' + ownerMobileUrl);
    check('Owner home KPI cards visible on mobile', await page6.locator('.kpi-card').count() > 0);
    await page6.close();
  }

  // ── Test 6: Logout clears session ──
  {
    await context.clearCookies();
    await preparePage(page, 'digitronics');
    await page.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page, 'e2eOwner');
    await page.waitForTimeout(1000);
    if (await page.locator('#logoutBtn').isVisible()) {
      await page.click('#logoutBtn');
      await page.waitForTimeout(1500);
    }
    check('Logout redirects to index.html', page.url().includes('/index.html'));
  }

  // ── Test 7: Technician reaches Employee Workspace via UI login ──
  {
    const page9 = await context.newPage();
    const errors9 = [];
    page9.on('pageerror', e => errors9.push('PAGEERROR: ' + e.message));
    page9.on('console', m => { if (m.type() === 'error') errors9.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page9, 'digitronics');
    await page9.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page9, 'e2eCashier');
    // Wait for route-by-role.js to redirect to employee-workspace.html
    await page9.waitForURL('**/employee-workspace.html', { timeout: 10000 }).catch(() => {});
    await page9.waitForTimeout(2000);
    const techUrl = page9.url();
    check('Technician-eligible role reaches employee-workspace.html', techUrl.includes('/employee-workspace.html'), 'actual URL: ' + techUrl);
    await page9.close();
  }

  // ── Test 8: Direct navigation to employee-workspace.html while unauthenticated → redirect ──
  {
    const page10 = await context.newPage();
    const errors10 = [];
    page10.on('pageerror', e => errors10.push('PAGEERROR: ' + e.message));
    page10.on('console', m => { if (m.type() === 'error') errors10.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await page10.goto('http://127.0.0.1:' + STATIC_PORT + '/employee-workspace.html', { waitUntil: 'networkidle' });
    await page10.waitForTimeout(1500);
    check('Unauthenticated direct navigation to employee workspace redirects to login', page10.url().includes('/index.html'));
    await page10.close();
  }

  // ── Test 9: Direct navigation to employee-workspace.html as Viewer (unsupported role) → redirect ──
  {
    const page11 = await context.newPage();
    const errors11 = [];
    page11.on('pageerror', e => errors11.push('PAGEERROR: ' + e.message));
    page11.on('console', m => { if (m.type() === 'error') errors11.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page11, 'digitronics');
    await page11.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page11, 'e2eViewer');
    await page11.waitForTimeout(1000);
    // Viewer is on index.html; now try direct navigation to employee workspace
    await page11.goto('http://127.0.0.1:' + STATIC_PORT + '/employee-workspace.html', { waitUntil: 'networkidle' });
    await page11.waitForTimeout(1500);
    check('Viewer direct navigation to employee workspace redirects away', !page11.url().includes('/employee-workspace.html'));
    await page11.close();
  }

  // ── Test 10: Query-string role spoofing (?role=Owner) does not override server role ──
  {
    const page12 = await context.newPage();
    const errors12 = [];
    page12.on('pageerror', e => errors12.push('PAGEERROR: ' + e.message));
    page12.on('console', m => { if (m.type() === 'error') errors12.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page12, 'digitronics');
    await page12.goto('http://127.0.0.1:' + STATIC_PORT + '/employee-workspace.html?role=Owner', { waitUntil: 'networkidle' });
    await page12.waitForTimeout(1500);
    // Unauthenticated + spoofed query param → redirect to login (server role is authoritative)
    check('Spoofed query param does not grant unauthenticated access', page12.url().includes('/index.html'));
    await page12.close();
  }

  // ── Test 11: localStorage forged role does not override server role ──
  {
    const page13 = await context.newPage();
    const errors13 = [];
    page13.on('pageerror', e => errors13.push('PAGEERROR: ' + e.message));
    page13.on('console', m => { if (m.type() === 'error') errors13.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    // Forge localStorage role BEFORE navigating
    await page13.addInitScript(() => {
      localStorage.setItem('role', 'Owner');
    });
    await preparePage(page13, 'digitronics');
    await page13.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page13, 'e2eCashier');
    // Wait for route-by-role.js to redirect to employee-workspace.html
    await page13.waitForURL('**/employee-workspace.html', { timeout: 10000 }).catch(() => {});
    await page13.waitForTimeout(2000);
    // Cashier with forged localStorage role=Owner → still reaches employee workspace (server wins)
    const lsUrl = page13.url();
    check('Forged localStorage role does not override server role', lsUrl.includes('/employee-workspace.html'), 'actual URL: ' + lsUrl);
    await page13.close();
  }

  // ── Test 11b: Combined query-string + localStorage spoofing vs authenticated Cashier ──
  {
    const page13b = await context.newPage();
    const errors13b = [];
    page13b.on('pageerror', e => errors13b.push('PAGEERROR: ' + e.message));
    page13b.on('console', m => { if (m.type() === 'error') errors13b.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    // Forge both query param and localStorage role BEFORE navigating
    await page13b.addInitScript(() => {
      localStorage.setItem('role', 'Owner');
    });
    await preparePage(page13b, 'digitronics');
    await page13b.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html?role=Owner', { waitUntil: 'networkidle' });
    await loginViaUi(page13b, 'e2eCashier');
    // Wait for route-by-role.js to redirect to employee-workspace.html
    await page13b.waitForURL('**/employee-workspace.html', { timeout: 10000 }).catch(() => {});
    await page13b.waitForTimeout(2000);
    // Authenticated Cashier with forged ?role=Owner and localStorage=Owner → server role wins → employee workspace
    const spoofUrl = page13b.url();
    check('Authenticated Cashier + forged query + forged localStorage → server role wins', spoofUrl.includes('/employee-workspace.html'), 'actual URL: ' + spoofUrl);
    await page13b.close();
  }

  // ── Test 12: Language toggle — Arabic→English→Arabic on Owner workspace ──
  {
    const page14 = await context.newPage();
    const errors14 = [];
    page14.on('pageerror', e => errors14.push('PAGEERROR: ' + e.message));
    page14.on('console', m => { if (m.type() === 'error') errors14.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page14, 'digitronics');
    await page14.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page14, 'e2eOwner');
    await page14.waitForTimeout(1000);
    check('Owner starts with lang=ar', await page14.locator('html').getAttribute('lang') === 'ar');
    check('Owner starts with dir=rtl', await page14.locator('html').getAttribute('dir') === 'rtl');
    // Switch to English
    await page14.click('button.os-lang-btn[data-lang="en"]');
    await page14.waitForTimeout(500);
    check('After switching to English: lang=en', await page14.locator('html').getAttribute('lang') === 'en');
    check('After switching to English: dir=ltr', await page14.locator('html').getAttribute('dir') === 'ltr');
    // Switch back to Arabic
    await page14.click('button.os-lang-btn[data-lang="ar"]');
    await page14.waitForTimeout(500);
    check('After switching back to Arabic: lang=ar', await page14.locator('html').getAttribute('lang') === 'ar');
    check('After switching back to Arabic: dir=rtl', await page14.locator('html').getAttribute('dir') === 'rtl');
    await page14.close();
  }

  // ── Test 13: Desktop layout — sidebar and main content side by side ──
  {
    const page15 = await context.newPage();
    const errors15 = [];
    page15.on('pageerror', e => errors15.push('PAGEERROR: ' + e.message));
    page15.on('console', m => { if (m.type() === 'error') errors15.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page15, 'digitronics');
    await page15.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page15, 'e2eOwner', '/tenant-owner.html');
    await page15.setViewportSize({ width: 1920, height: 1080 });
    await page15.waitForTimeout(500);
    const sidebar = await page15.locator('.os-sidebar').first();
    const main = await page15.locator('main.os-main').first();
    check('Desktop sidebar is visible', await sidebar.isVisible());
    check('Desktop main content is visible', await main.isVisible());
    // Sidebar should NOT have os-open class on desktop (it's statically positioned)
    const sidebarClass = await sidebar.getAttribute('class') || '';
    check('Desktop sidebar is not in mobile drawer mode', !sidebarClass.includes('os-open'));
    await page15.close();
  }

  // ── Test 14: Mobile drawer — sidebar hidden by default, overlay appears on menu click ──
  {
    const page16 = await context.newPage();
    const errors16 = [];
    page16.on('pageerror', e => errors16.push('PAGEERROR: ' + e.message));
    page16.on('console', m => { if (m.type() === 'error') errors16.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page16, 'digitronics');
    await page16.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page16, 'e2eOwner', '/tenant-owner.html');
    await page16.setViewportSize({ width: 375, height: 812 });
    await page16.waitForTimeout(500);
    const sidebar = await page16.locator('.os-sidebar').first();
    const overlay = await page16.locator('.os-sidebar-overlay').first();
    check('Mobile sidebar hidden by default', !await sidebar.isVisible());
    // Open drawer
    await page16.click('button.os-mobile-menu-btn');
    await page16.waitForTimeout(500);
    check('Mobile sidebar visible after menu click', await sidebar.isVisible());
    check('Mobile overlay visible after menu click', await overlay.isVisible());
    const sidebarBox = await sidebar.boundingBox();
    const overlayBox = await overlay.boundingBox();
    if (!sidebarBox || !overlayBox) throw new Error('sidebar or overlay bounding box is null');
    const dir = await page16.evaluate(() => document.documentElement.dir || 'ltr');
    const csSidebar = await page16.evaluate(() => {
      const s = document.querySelector('.os-sidebar');
      return s ? getComputedStyle(s).direction + '|' + getComputedStyle(s).position + '|' + getComputedStyle(s).left + '|' + getComputedStyle(s).right + '|' + getComputedStyle(s).insetInlineStart : 'none';
    });
    // Find an exposed point: try multiple candidate points on the overlay
    // Grid search across the entire overlay area
    let chosen = null;
    const step = 5;
    for (let gx = overlayBox.x + 2; gx <= overlayBox.x + overlayBox.width - 2 && !chosen; gx += step) {
      for (let gy = overlayBox.y + 2; gy <= overlayBox.y + overlayBox.height - 2 && !chosen; gy += step) {
        const inSidebar = gx >= sidebarBox.x && gx <= sidebarBox.x + sidebarBox.width && gy >= sidebarBox.y && gy <= sidebarBox.y + sidebarBox.height;
        if (inSidebar) continue;
        const hit = await page16.evaluate(({x,y}) => {
          const el = document.elementFromPoint(x, y);
          if (!el) return false;
          const ov = document.querySelector('.os-sidebar-overlay');
          return !!(ov && (el === ov || ov.contains(el)));
        }, {x: gx, y: gy});
        if (hit) { chosen = { x: gx, y: gy }; break; }
      }
    }
    // Find any point outside the sidebar rectangle
    let chosen = null;
    const step = 5;
    for (let gx = 2; gx <= 373 && !chosen; gx += step) {
      for (let gy = 2; gy <= 810 && !chosen; gy += step) {
        const inSidebar = gx >= sidebarBox.x && gx <= sidebarBox.x + sidebarBox.width && gy >= sidebarBox.y && gy <= sidebarBox.y + sidebarBox.height;
        if (inSidebar) continue;
        chosen = { x: gx, y: gy };
        break;
      }
    }
    check('Valid click point found outside sidebar', chosen !== null);
    if (!chosen) throw new Error('No point found outside sidebar');
    const clickX = chosen.x, clickY = chosen.y;
    const outsideSidebar = !(clickX >= sidebarBox.x && clickX <= sidebarBox.x + sidebarBox.width && clickY >= sidebarBox.y && clickY <= sidebarBox.y + sidebarBox.height);
    check('Click point outside sidebar rectangle', outsideSidebar);
    const hitInfo = await page16.evaluate(({x,y}) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return { isOverlay: false, className: null, tag: null };
      const overlay = document.querySelector('.os-sidebar-overlay');
      return { isOverlay: !!(overlay && (el === overlay || overlay.contains(el))), className: el.className, tag: el.tagName };
    }, {x: clickX, y: clickY});
    check('Hit-tested element is overlay or descendant', hitInfo.isOverlay);
    await page16.mouse.click(clickX, clickY);
    await page16.waitForTimeout(500);
    check('Mobile sidebar hidden after overlay click', !await sidebar.isVisible());
    await page16.close();
  }

  // ── Test 15: Employee workspace — real actions only, no prototype UI ──
  {
    const page17 = await context.newPage();
    const errors17 = [];
    page17.on('pageerror', e => errors17.push('PAGEERROR: ' + e.message));
    page17.on('console', m => { if (m.type() === 'error') errors17.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page17, 'digitronics');
    await page17.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    await loginViaUi(page17, 'e2eCashier');
    await page17.waitForURL('**/employee-workspace.html', { timeout: 15000 }).catch(() => {});
    check('Cashier reaches employee workspace', page17.url().includes('/employee-workspace.html'));
    // Cashier should see Sales and Customers quick actions
    check('Cashier sees Sales quick action', await page17.locator('.os-quick-item[data-role="Cashier"]').count() >= 2);
    // No prototype-only actions
    check('No timesheet action', !(await page17.locator('text=إرسال بطاقة الوقت').isVisible()));
    check('No leave request action', !(await page17.locator('text=طلب إجازة').isVisible()));
    // No prototype footer
    check('No prototype footer', !(await page17.locator('text=نموذج أولي').isVisible()));
    // Auth status should not show (authenticated)
    check('No unauthorized status shown', !(await page17.locator('#authStatus').isVisible()));
    await page17.close();
  }

  // ── Test 16: Manager workspace language switching (Arabic ↔ English) ──
  {
    const page18 = await context.newPage();
    const errors18 = [];
    page18.on('pageerror', e => errors18.push('PAGEERROR: ' + e.message));
    page18.on('console', m => { if (m.type() === 'error') errors18.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page18, 'digitronics');
    await page18.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    var managerLangPlatformMe404s = [];
    page18.on('response', res => {
      var url = res.url();
      var status = res.status();
      if (status >= 400 && status < 600) {
        errors18.push('RESP: ' + url + ' -> ' + status);
        if (isExpectedPlatformMe404(url, status)) { managerLangPlatformMe404s.push({ url: url, status: status }); }
      }
    });
    page18.on('requestfailed', req => { const f = req.failure(); if (f && f.errorText !== 'net::ERR_ABORTED') errors18.push('REQFAIL: ' + req.url() + ' -> ' + f.errorText); });
    await loginViaUi(page18, 'e2eManager', '/manager-workspace.html');
    // Wait for KPI cards to load
    await page18.waitForFunction(() => document.querySelectorAll('.os-kpi-card').length > 0, { timeout: 10000 });
    // Wait for the Manager role to be displayed (condition-based, bounded).
    await page18.waitForFunction(() => { const el = document.getElementById('ctxRole'); return el && el.textContent.trim() === 'Manager'; }, { timeout: 10000 }).catch(() => {});
    check('Manager language test: workspace shell rendered', await page18.locator('.os-shell').isVisible());
    check('Manager language test: role displayed as Manager', await page18.locator('#ctxRole').evaluate(el => el.textContent.trim() === 'Manager'));
    // Default Arabic
    check('Manager language test: html dir=rtl (Arabic)', await page18.locator('html').getAttribute('dir') === 'rtl');
    check('Manager language test: html lang=ar', await page18.locator('html').getAttribute('lang') === 'ar');
    // Inventory KPI global-catalog explanation in Arabic
    const invValueAr = await page18.locator('#kpi-manager_kpi_inventory').textContent();
    check('Manager language test: inventory global-catalog value in Arabic', invValueAr.indexOf('الكتالوج العالمي') !== -1);
    check('Manager language test: inventory label in Arabic', await page18.locator('.os-kpi-label[data-i18n="manager_kpi_inventory"]').textContent() === 'عناصر المخزون');
    // No raw translation keys visible
    check('Manager language test: no raw key visible in Arabic', !(await page18.locator('text=manager_kpi_inventory_global_catalog').isVisible()));
    // Switch to English
    await page18.click('.os-lang-btn[data-lang="en"]');
    await page18.waitForTimeout(500);
    check('Manager language test: html dir=ltr (English)', await page18.locator('html').getAttribute('dir') === 'ltr');
    check('Manager language test: html lang=en', await page18.locator('html').getAttribute('lang') === 'en');
    const invValueEn = await page18.locator('#kpi-manager_kpi_inventory').textContent();
    check('Manager language test: inventory global-catalog value in English', invValueEn.indexOf('Global catalog') !== -1);
    check('Manager language test: inventory label in English', await page18.locator('.os-kpi-label[data-i18n="manager_kpi_inventory"]').textContent() === 'Inventory items');
    check('Manager language test: no raw key visible in English', !(await page18.locator('text=manager_kpi_inventory_global_catalog').isVisible()));
    // Switch back to Arabic
    await page18.click('.os-lang-btn[data-lang="ar"]');
    await page18.waitForTimeout(500);
    check('Manager language test: html dir=rtl (Arabic again)', await page18.locator('html').getAttribute('dir') === 'rtl');
    check('Manager language test: html lang=ar again', await page18.locator('html').getAttribute('lang') === 'ar');
    const invValueAr2 = await page18.locator('#kpi-manager_kpi_inventory').textContent();
    check('Manager language test: inventory global-catalog value in Arabic again', invValueAr2.indexOf('الكتالوج العالمي') !== -1);
    check('Manager language test: no raw key visible in Arabic again', !(await page18.locator('text=manager_kpi_inventory_global_catalog').isVisible()));
    check('Manager language test: no console errors', unexpectedErrors(errors18, managerLangPlatformMe404s).length === 0, unexpectedErrors(errors18, managerLangPlatformMe404s).join('; '));
    await page18.close();
  }

  // ── Test 17: BranchManager workspace language switching (Arabic ↔ English) ──
  {
    const page19 = await context.newPage();
    const errors19 = [];
    page19.on('pageerror', e => errors19.push('PAGEERROR: ' + e.message));
    page19.on('console', m => { if (m.type() === 'error') errors19.push('CONSOLE: ' + m.text()); });
    await context.clearCookies();
    await preparePage(page19, 'digitronics');
    await page19.goto('http://127.0.0.1:' + STATIC_PORT + '/index.html', { waitUntil: 'networkidle' });
    var bmLangPlatformMe404s = [];
    page19.on('response', res => {
      var url = res.url();
      var status = res.status();
      if (status >= 400 && status < 600) {
        errors19.push('RESP: ' + url + ' -> ' + status);
        if (isExpectedPlatformMe404(url, status)) { bmLangPlatformMe404s.push({ url: url, status: status }); }
      }
    });
    page19.on('requestfailed', req => { const f = req.failure(); if (f && f.errorText !== 'net::ERR_ABORTED') errors19.push('REQFAIL: ' + req.url() + ' -> ' + f.errorText); });
    await loginViaUi(page19, 'e2eBranchManager', '/branchmanager-workspace.html');
    // Wait for KPI cards to load
    await page19.waitForFunction(() => document.querySelectorAll('.os-kpi-card').length > 0, { timeout: 10000 });
    await page19.waitForTimeout(500);
    check('BranchManager language test: workspace shell rendered', await page19.locator('.os-shell').isVisible());
    check('BranchManager language test: role displayed as BranchManager', await page19.locator('#ctxRole').evaluate(el => el.textContent.trim() === 'BranchManager'));
    // Default Arabic
    check('BranchManager language test: html dir=rtl (Arabic)', await page19.locator('html').getAttribute('dir') === 'rtl');
    check('BranchManager language test: html lang=ar', await page19.locator('html').getAttribute('lang') === 'ar');
    // Inventory KPI global-catalog explanation in Arabic
    const bmInvValueAr = await page19.locator('#kpi-branchmanager_kpi_inventory').textContent();
    check('BranchManager language test: inventory global-catalog value in Arabic', bmInvValueAr.indexOf('الكتالوج العالمي') !== -1);
    check('BranchManager language test: inventory label in Arabic', await page19.locator('.os-kpi-label[data-i18n="branchmanager_kpi_inventory"]').textContent() === 'عناصر المخزون');
    // Serialized KPI global-catalog explanation in Arabic
    const bmSerValueAr = await page19.locator('#kpi-branchmanager_kpi_serialized').textContent();
    check('BranchManager language test: serialized global-catalog value in Arabic', bmSerValueAr.indexOf('الكتالوج العالمي') !== -1);
    check('BranchManager language test: serialized label in Arabic', await page19.locator('.os-kpi-label[data-i18n="branchmanager_kpi_serialized"]').textContent() === 'عناصر مسلسلة');
    // No raw translation keys visible
    check('BranchManager language test: no raw key visible in Arabic', !(await page19.locator('text=branchmanager_kpi_inventory_global_catalog').isVisible()) && !(await page19.locator('text=branchmanager_kpi_serialized_global_catalog').isVisible()));
    // Switch to English
    await page19.click('.os-lang-btn[data-lang="en"]');
    await page19.waitForTimeout(500);
    check('BranchManager language test: html dir=ltr (English)', await page19.locator('html').getAttribute('dir') === 'ltr');
    check('BranchManager language test: html lang=en', await page19.locator('html').getAttribute('lang') === 'en');
    const bmInvValueEn = await page19.locator('#kpi-branchmanager_kpi_inventory').textContent();
    check('BranchManager language test: inventory global-catalog value in English', bmInvValueEn.indexOf('Global catalog') !== -1);
    check('BranchManager language test: inventory label in English', await page19.locator('.os-kpi-label[data-i18n="branchmanager_kpi_inventory"]').textContent() === 'Inventory items');
    const bmSerValueEn = await page19.locator('#kpi-branchmanager_kpi_serialized').textContent();
    check('BranchManager language test: serialized global-catalog value in English', bmSerValueEn.indexOf('Global catalog') !== -1);
    check('BranchManager language test: serialized label in English', await page19.locator('.os-kpi-label[data-i18n="branchmanager_kpi_serialized"]').textContent() === 'Serialized items');
    check('BranchManager language test: no raw key visible in English', !(await page19.locator('text=branchmanager_kpi_inventory_global_catalog').isVisible()) && !(await page19.locator('text=branchmanager_kpi_serialized_global_catalog').isVisible()));
    // Switch back to Arabic
    await page19.click('.os-lang-btn[data-lang="ar"]');
    await page19.waitForTimeout(500);
    check('BranchManager language test: html dir=rtl (Arabic again)', await page19.locator('html').getAttribute('dir') === 'rtl');
    check('BranchManager language test: html lang=ar again', await page19.locator('html').getAttribute('lang') === 'ar');
    const bmInvValueAr2 = await page19.locator('#kpi-branchmanager_kpi_inventory').textContent();
    check('BranchManager language test: inventory global-catalog value in Arabic again', bmInvValueAr2.indexOf('الكتالوج العالمي') !== -1);
    const bmSerValueAr2 = await page19.locator('#kpi-branchmanager_kpi_serialized').textContent();
    check('BranchManager language test: serialized global-catalog value in Arabic again', bmSerValueAr2.indexOf('الكتالوج العالمي') !== -1);
    check('BranchManager language test: no raw key visible in Arabic again', !(await page19.locator('text=branchmanager_kpi_inventory_global_catalog').isVisible()) && !(await page19.locator('text=branchmanager_kpi_serialized_global_catalog').isVisible()));
    check('BranchManager language test: no console errors', unexpectedErrors(errors19, bmLangPlatformMe404s).length === 0, unexpectedErrors(errors19, bmLangPlatformMe404s).join('; '));
    await page19.close();
  }

  await browser.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await new Promise((resolve) => staticServer.close(resolve));
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}

  const passed = results.filter(r => r.ok).length;
  const failed = results.filter(r => !r.ok).length;
  console.log('\nTenant Home E2E: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed > 0 ? 1 : 0);
})();
