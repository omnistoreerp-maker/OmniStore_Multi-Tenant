// Laptop responsive layout E2E — Playwright
// Real acceptance gate: fails on navigation errors, missing CSS, DOM overflow.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = parseInt(process.argv[2] || '19200', 10);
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
  // Set direction
  await page.evaluate((d) => { document.documentElement.dir = d; document.documentElement.lang = d === 'rtl' ? 'ar' : 'en'; }, dir);

  // Navigate — fail explicitly on any error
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
  await page.waitForTimeout(3000);

  // Check omni-unified.css loaded
  const cssInfo = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
    const omniLink = links.find(l => l.href && l.href.includes('omni-unified.css'));
    const hasSheet = Array.from(document.styleSheets).some(s => s.href && s.href.includes('omni-unified.css'));
    return { hasLink: !!omniLink, hasSheet, href: omniLink ? omniLink.href : null };
  });
  if (!cssInfo.hasLink) {
    errors.push('CSS_MISSING_LINK: omni-unified.css link not found');
  }
  if (!cssInfo.hasSheet) {
    errors.push('CSS_NOT_LOADED: omni-unified.css stylesheet not available');
  }

  // Check dir attribute
  const actualDir = await page.evaluate(() => document.documentElement.dir);
  if (actualDir !== dir) {
    errors.push('DIR_MISMATCH: expected ' + dir + ' got ' + actualDir);
  }

  // Check horizontal overflow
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

  // Check elements exceeding viewport
  const overflowing = await page.evaluate((vw) => {
    const results = [];
    const els = document.querySelectorAll('*');
    for (const el of els) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.right > vw + 2) {
        const cls = el.className && typeof el.className === 'string' ? el.className.split(' ').slice(0, 3).join('.') : '';
        const id = el.id || '';
        const cs = window.getComputedStyle(el);
        results.push({
          tag: el.tagName,
          cls: cls,
          id: id,
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
          minWidth: cs.minWidth,
          overflow: cs.overflow,
        });
      }
    }
    return results.slice(0, 10);
  }, vp.width);

  for (const o of overflowing) {
    // Skip hidden elements and intentional scroll containers
    if (o.overflow === 'auto' || o.overflow === 'scroll' || o.width === 0) continue;
    errors.push('ELEMENT_OVERFLOW: <' + o.tag + '> cls="' + o.cls + '" id="' + o.id + '" left=' + o.left + ' right=' + o.right + ' width=' + o.width + ' minWidth=' + o.minWidth);
  }

  // Check sidebar/main-content if present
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

  return errors;
}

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
        const url = 'http://127.0.0.1:' + PORT + '/' + pageConfig.file;
        const errors = await checkPage(page, url, vp, dir);

        const safeName = pageConfig.file.replace('.html', '');
        const screenshotName = safeName + '-' + vp.width + 'x' + vp.height + '-' + dir + '.png';
        const screenshotPath = path.join(SCREENSHOT_DIR, screenshotName);
        await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});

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
  console.log('\n========================================');
  console.log('Total tests: ' + totalTests);
  console.log('Total failures: ' + totalFailures);
  console.log('Screenshots saved to: ' + SCREENSHOT_DIR);
  console.log('========================================');
  process.exit(totalFailures > 0 ? 1 : 0);
})();