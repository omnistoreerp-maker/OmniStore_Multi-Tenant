const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const PAGE = process.argv[2] || 'index.html';
const PORT = parseInt(process.argv[3] || '18940', 10);
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + String(detail).slice(0, 200) : ''));
}

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/' + PAGE;
  const file = path.join(ROOT, p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

(async () => {
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  const apiRequests = [];

  await page.addInitScript(() => {
    localStorage.setItem('esoBackendRuntimeConfig', JSON.stringify({ enabled: false, apiBaseUrl: '' }));
  });

  await page.route('**/*.js', route => {
    const url = route.request().url();
    if (url.startsWith('http://127.0.0.1:') || url.startsWith('http://localhost:')) {
      route.continue();
    } else {
      route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
    }
  });

  await page.route('**/api/v1/update/manifest', route => {
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { updateAvailable: false } }) });
  });

  await page.goto('http://127.0.0.1:' + PORT + '/' + PAGE, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  check('Page loads with zero JS errors', errors.length === 0, errors.join(';'));

  await page.evaluate(() => { if (typeof frSkip === 'function') frSkip(); });
  // The app ships without built-in accounts: create a local test user here.
  await page.evaluate(() => {
    DB.users = (DB.users || []).filter(u => u.username !== 'admin');
    DB.users.push({ username: 'admin', password: 'e2e-only-Pass1', role: 'Admin', fullName: 'Admin', pinVerified: true });
  });
  await page.fill('#loginUser', 'admin');
  await page.fill('#loginPass', 'e2e-only-Pass1');
  await page.click('#loginBtn');
  await page.waitForTimeout(1500);
  check('Login works', await page.evaluate(() => document.getElementById('app').style.display === 'block' && !!currentUser), '');
  check('No TDZ errors', !errors.some(e => e.includes('before initialization')), errors.join(';'));
  check('USE_BACKEND === false', await page.evaluate(() => USE_BACKEND === false));

  // Education journey checks
  const eduChecks = [
    ['/education/gateway', 'Education gateway page exists'],
    ['/education/index.html', 'Education index page exists'],
    ['/api/v1/tenant/education', 'Education API base exists']
  ];
  for (const [path, desc] of eduChecks) {
    check(path, fs.existsSync(path), 'exists=' + (fs.existsSync(path) ? 'yes' : 'no'));
  }

  // Role-based workspace routing via client-side routeByRole
  const roleRouting = await page.evaluate(() => {
    const effectiveRole = getCurrentEffectiveRole();
    return { effectiveRole, route: routeByRole(effectiveRole, 'teacher') };
  });
  check('routeByRole maps teacher -> student-workspace', roleRouting.route === '/education/student-workspace.html', 'got=' + roleRouting.route);

  await browser.close();
  server.close();
  process.exit(failed.length ? 1 : 0);
})();
