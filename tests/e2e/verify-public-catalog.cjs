const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8771;
const ROOT = path.resolve(__dirname, '..', '..');

// Mock catalog: 4 public + 14 tenant services = 18 total, no Master/Internal/diagnostic
const MOCK_CATALOG = {
  success: true,
  data: {
    services: [
      { id: 'dashboard', title: 'Dashboard', description: 'KPI overview and daily reports.', category: 'overview', scope: 'tenant', status: 'READY', url: '/dashboard' },
      { id: 'products', title: 'Products', description: 'Inventory items, categories, brands, serial lookup.', category: 'inventory', scope: 'tenant', status: 'READY', url: '/products' },
      { id: 'customers', title: 'Customers', description: 'Customer data, accounts, statements, CRM, bulk messages.', category: 'sales', scope: 'tenant', status: 'PARTIAL', url: '/customers' },
      { id: 'suppliers', title: 'Suppliers', description: 'Supplier data and accounts.', category: 'inventory', scope: 'tenant', status: 'BACKEND_ONLY', url: '/suppliers' },
      { id: 'inventory', title: 'Inventory', description: 'Warehouses, full count, transfer, stock movement.', category: 'inventory', scope: 'tenant', status: 'READY', url: '/inventory' },
      { id: 'purchases', title: 'Purchases', description: 'Purchase invoices.', category: 'sales', scope: 'tenant', status: 'NOT_VERIFIED', url: '/purchases' },
      { id: 'sales', title: 'Point of Sale (POS)', description: 'POS, invoice archive, returns, quotes.', category: 'sales', scope: 'tenant', status: 'READY', url: '/sales' },
      { id: 'treasury', title: 'Treasury', description: 'Treasury balance, receipt/payment vouchers, expenses, transfers.', category: 'finance', scope: 'tenant', status: 'READY', url: '/treasury' },
      { id: 'hr', title: 'HR Management', description: 'HR management, employee list, performance report, partners.', category: 'hr', scope: 'tenant', status: 'READY', url: '/hr' },
      { id: 'identity', title: 'Users & Permissions', description: 'User and permission management.', category: 'admin', scope: 'tenant', status: 'READY', url: '/identity' },
      { id: 'governance', title: 'Audit & Workflow', description: 'Operation log, audit trail, workflow center.', category: 'admin', scope: 'tenant', status: 'READY', url: '/governance' },
      { id: 'settings', title: 'Settings', description: 'OmniStore settings and OmniStore ERP (PWA).', category: 'general', scope: 'tenant', status: 'READY', url: '/settings' },
      { id: 'education', title: 'Education Suite', description: 'Education centers, teachers, students, enrollments.', category: 'education', scope: 'tenant', status: 'READY', url: '/education' },
      { id: 'student_services', title: 'Student Services Suite', description: 'Pricing, orders, cards, settings.', category: 'education', scope: 'tenant', status: 'READY', url: '/student_services' },
      { id: 'online-games', title: 'Online Games', description: 'Open-source HTML5 games playable instantly in browser.', category: 'general', scope: 'public', status: 'READY', url: 'https://example.com/games' },
      { id: 'media-reels', title: 'Media Reels', description: 'Media content and reels sharing.', category: 'general', scope: 'public', status: 'READY', url: 'https://example.com/reels' },
      { id: 'store', title: 'Store', description: 'Online store to browse products and services.', category: 'sales', scope: 'public', status: 'READY', url: 'https://example.com/store' },
      { id: 'marketplace', title: 'Marketplace', description: 'Visitor-facing marketplace for products and services.', category: 'sales', scope: 'public', status: 'PARTIAL', url: 'https://example.com/marketplace' }
    ]
  }
};

(async () => {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (url.pathname === '/api/v1/platform-public/services-catalog') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(MOCK_CATALOG));
      return;
    }
    let filePath = path.join(ROOT, url.pathname === '/' ? '/services-public.html' : url.pathname);
    if (!filePath.startsWith(ROOT + path.sep) && filePath !== ROOT) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      const ext = path.extname(filePath).toLowerCase();
      const ct = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' }[ext] || 'text/plain';
      res.writeHead(200, { 'Content-Type': ct });
      res.end(data);
    });
  });
  await new Promise((resolve) => server.listen(PORT, resolve));

  const browser = await chromium.launch({ headless: true });
  const results = [];

  const check = (name, cond, detail = '') => {
    results.push({ name, pass: cond, detail });
    console.log((cond ? 'PASS' : 'FAIL') + '  ' + name + (detail ? ' :: ' + detail : ''));
  };

  // ---- Test 1: Tenant READY - button enabled, click navigates specifically to /services.html ----
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`http://localhost:${PORT}/services-public.html`, { waitUntil: 'networkidle' });

    const cards = page.locator('.service-card.tenant');
    const count = await cards.count();
    let foundReady = false;
    let readyCardIndex = -1;
    const cardInfos = [];
    for (let i = 0; i < count; i++) {
      const card = cards.nth(i);
      const btn = card.locator('.cta-btn');
      const btnDisabled = await btn.isDisabled();
      const btnText = (await btn.textContent() || '').trim();
      cardInfos.push({ index: i, btnDisabled, btnText });
    }
    for (const info of cardInfos) {
      if (info.btnText === 'تسجيل الدخول للاستخدام') {
        check('Tenant READY: button enabled (not disabled)', !info.btnDisabled);
        check('Tenant READY: button text is ctaTenant', info.btnText === 'تسجيل الدخول للاستخدام');
        foundReady = true;
        readyCardIndex = info.index;
      } else if (info.btnText === 'قيد الاستكمال') {
        check('Tenant PARTIAL: button disabled', info.btnDisabled);
        check('Tenant PARTIAL: button text is ctaPartial', info.btnText === 'قيد الاستكمال');
      } else if (info.btnText === 'خلفي فقط') {
        check('Tenant BACKEND_ONLY: button disabled', info.btnDisabled);
        check('Tenant BACKEND_ONLY: button text is ctaBackend', info.btnText === 'خلفي فقط');
      } else if (info.btnText === 'قريبًا') {
        check('Tenant NOT_VERIFIED: button disabled', info.btnDisabled);
        check('Tenant NOT_VERIFIED: button text is ctaSoon', info.btnText === 'قريبًا');
      }
    }
    check('Tenant READY card found', foundReady);
    if (readyCardIndex >= 0) {
      const btn = cards.nth(readyCardIndex).locator('.cta-btn');
      await btn.click();
      await page.waitForTimeout(1000);
      const navUrl = page.url();
      check('Tenant READY: click navigates to services.html', navUrl.includes('/services.html'), 'actual URL: ' + navUrl);
    }
    await page.close();
  }

  // ---- Test 2: Tenant non-READY - no navigation, disabled button ----
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`http://localhost:${PORT}/services-public.html`, { waitUntil: 'networkidle' });

    const cards = page.locator('.service-card.tenant');
    const count = await cards.count();
    let foundNonReady = false;
    const cardInfos = [];
    for (let i = 0; i < count; i++) {
      const card = cards.nth(i);
      const btn = card.locator('.cta-btn');
      const btnDisabled = await btn.isDisabled();
      const btnText = (await btn.textContent() || '').trim();
      cardInfos.push({ btnDisabled, btnText });
    }
    for (const info of cardInfos) {
      if (info.btnText === 'قيد الاستكمال' || info.btnText === 'خلفي فقط' || info.btnText === 'قريبًا') {
        foundNonReady = true;
        check('Tenant non-READY: button disabled', info.btnDisabled);
      }
    }
    check('Tenant non-READY card found', foundNonReady);
    await page.close();
  }

  // ---- Test 3: Public READY - click actual CTA button, verify popup destination ----
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`http://localhost:${PORT}/services-public.html`, { waitUntil: 'networkidle' });

    const cards = page.locator('.service-card.public');
    const count = await cards.count();
    let foundPublicReady = false;
    let readyCardIndex = -1;
    const cardInfos = [];
    for (let i = 0; i < count; i++) {
      const card = cards.nth(i);
      const btn = card.locator('.cta-btn');
      const btnDisabled = await btn.isDisabled();
      const btnText = (await btn.textContent() || '').trim();
      cardInfos.push({ index: i, btnDisabled, btnText });
    }
    for (const info of cardInfos) {
      if (info.btnText === 'افتح الخدمة') {
        check('Public READY: button enabled', !info.btnDisabled);
        check('Public READY: button text is ctaReady', info.btnText === 'افتح الخدمة');
        foundPublicReady = true;
        readyCardIndex = info.index;
      } else if (info.btnText === 'قيد الاستكمال') {
        check('Public PARTIAL: button disabled', info.btnDisabled);
        check('Public PARTIAL: button text is ctaPartial', info.btnText === 'قيد الاستكمال');
      }
    }
    check('Public READY card found', foundPublicReady);
    if (readyCardIndex >= 0) {
      const card = cards.nth(readyCardIndex);
      const btn = card.locator('.cta-btn');
      const [newPage] = await Promise.all([
        page.context().waitForEvent('page'),
        btn.click()
      ]);
      await newPage.waitForLoadState();
      check('Public READY: CTA button click opened real destination URL', newPage.url().includes('example.com'), 'actual URL: ' + newPage.url());
      await newPage.close();
    }
    await page.close();
  }

  // ---- Test 4: Public non-READY - no action, no link ----
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`http://localhost:${PORT}/services-public.html`, { waitUntil: 'networkidle' });

    const cards = page.locator('.service-card.public');
    const count = await cards.count();
    let foundPublicNonReady = false;
    const cardInfos = [];
    for (let i = 0; i < count; i++) {
      const card = cards.nth(i);
      const btn = card.locator('.cta-btn');
      const btnDisabled = await btn.isDisabled();
      const btnText = (await btn.textContent() || '').trim();
      const openLinks = await card.locator('a').count();
      cardInfos.push({ btnDisabled, btnText, openLinks });
    }
    for (const info of cardInfos) {
      if (info.btnText === 'قيد الاستكمال') {
        foundPublicNonReady = true;
        check('Public PARTIAL: button disabled', info.btnDisabled);
        check('Public PARTIAL: no open-in-new link', info.openLinks === 0);
      }
    }
    check('Public non-READY card found', foundPublicNonReady);
    await page.close();
  }

  // ---- Test 5: Language switch AR <-> EN - titles, service names, categories ----
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`http://localhost:${PORT}/services-public.html`, { waitUntil: 'networkidle' });

    check('AR: html lang=ar', await page.locator('html').getAttribute('lang') === 'ar');
    check('AR: html dir=rtl', await page.locator('html').getAttribute('dir') === 'rtl');
    check('AR: page title Arabic', await page.locator('#pageTitle').textContent() === 'كتالوج خدمات OmniStore العام');

    // Verify hr category translation in Arabic
    const hrCatAr = await page.locator('.scope-chip').filter({ hasText: 'الموارد البشرية' }).count();
    check('AR: hr category translation present', hrCatAr > 0);

    // Verify education category translation in Arabic
    const eduCatAr = await page.locator('.scope-chip').filter({ hasText: 'التعليم' }).count();
    check('AR: education category translation present', eduCatAr > 0);

    // Verify service name in Arabic
    const hrServiceNameAr = await page.locator('h3').filter({ hasText: 'إدارة HR' }).count();
    check('AR: hr service name Arabic', hrServiceNameAr > 0);

    const eduServiceNameAr = await page.locator('h3').filter({ hasText: 'حزمة التعليم' }).count();
    check('AR: education service name Arabic', eduServiceNameAr > 0);

    await page.locator('#langSwitch .omni-lang-btn[data-lang="en"]').click();
    await page.waitForTimeout(300);

    check('EN: html lang=en', await page.locator('html').getAttribute('lang') === 'en');
    check('EN: html dir=ltr', await page.locator('html').getAttribute('dir') === 'ltr');
    check('EN: page title English', await page.locator('#pageTitle').textContent() === 'OmniStore Public Services Catalog');

    // Verify hr category translation in English
    const hrCatEn = await page.locator('.scope-chip').filter({ hasText: 'HR' }).count();
    check('EN: hr category translation present', hrCatEn > 0);

    // Verify education category translation in English
    const eduCatEn = await page.locator('.scope-chip').filter({ hasText: 'Education' }).count();
    check('EN: education category translation present', eduCatEn > 0);

    // Verify service name in English
    const hrServiceNameEn = await page.locator('h3').filter({ hasText: 'HR Management' }).count();
    check('EN: hr service name English', hrServiceNameEn > 0);

    const eduServiceNameEn = await page.locator('h3').filter({ hasText: 'Education Suite' }).count();
    check('EN: education service name English', eduServiceNameEn > 0);

    await page.locator('#langSwitch .omni-lang-btn[data-lang="ar"]').click();
    await page.waitForTimeout(300);
    check('AR after switch back: lang=ar', await page.locator('html').getAttribute('lang') === 'ar');
    await page.close();
  }

  // ---- Test 6: Language persists after refresh ----
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`http://localhost:${PORT}/services-public.html`, { waitUntil: 'networkidle' });
    await page.locator('#langSwitch .omni-lang-btn[data-lang="en"]').click();
    await page.waitForTimeout(300);
    check('EN before refresh: lang=en', await page.locator('html').getAttribute('lang') === 'en');

    await page.reload({ waitUntil: 'networkidle' });
    check('EN after refresh: lang=en', await page.locator('html').getAttribute('lang') === 'en');
    await page.close();
  }

  // ---- Test 7: Catalog shows 18 services, no Master/Internal/diagnostic data ----
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`http://localhost:${PORT}/services-public.html`, { waitUntil: 'networkidle' });

    const cardCount = await page.locator('.service-card').count();
    check('Catalog: 18 service cards', cardCount === 18);

    const allText = await page.locator('.service-card').allTextContents();
    const combined = allText.join(' ');
    check('Catalog: no Master data', !combined.includes('Master'));
    check('Catalog: no Internal data', !combined.toLowerCase().includes('internal'));
    check('Catalog: no diagnostic data', !combined.toLowerCase().includes('diagnostic'));
    await page.close();
  }

  await browser.close();
  await new Promise((resolve) => server.close(resolve));

  const passed = results.filter(r => r.pass).length;
  const failed = results.filter(r => !r.pass).length;
  console.log(`\nPublic catalog acceptance: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
