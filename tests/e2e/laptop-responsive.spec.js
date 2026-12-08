// Laptop responsive layout E2E — Playwright
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = parseInt(process.argv[2] || '19200', 10);
const VIEWPORTS = [
  { width: 1280, height: 720, name: 'small-laptop' },
  { width: 1366, height: 768, name: 'standard-laptop' },
  { width: 1440, height: 900, name: 'large-laptop' },
  { width: 1600, height: 900, name: 'desktop' },
  { width: 390, height: 844, name: 'mobile' },
];
const PAGES = ['index.html', 'services-public.html', 'services.html'];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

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

(async () => {
  const server = http.createServer(serveFile);
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch();
  let failures = 0;

  for (const vp of VIEWPORTS) {
    for (const page of PAGES) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const p = await context.newPage();
      await p.goto('http://127.0.0.1:' + PORT + '/' + page, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
      await p.waitForTimeout(2000);

      const overflow = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
      if (overflow) {
        const sw = await p.evaluate(() => document.documentElement.scrollWidth);
        const cw = await p.evaluate(() => document.documentElement.clientWidth);
        console.log('FAIL | ' + page + ' @ ' + vp.name + ' (' + vp.width + 'x' + vp.height + ') | overflow: scrollWidth=' + sw + ' clientWidth=' + cw);
        failures++;
      } else {
        console.log('PASS | ' + page + ' @ ' + vp.name + ' (' + vp.width + 'x' + vp.height + ') | no overflow');
      }

      const cssLoaded = await p.evaluate(() => {
        return Array.from(document.styleSheets).some(s => s.href && s.href.includes('omni-unified.css'));
      });
      if (!cssLoaded) {
        console.log('WARN | ' + page + ' @ ' + vp.name + ' | omni-unified.css not detected');
      }

      await context.close();
    }
  }

  await browser.close();
  server.close();
  console.log('\nTotal failures: ' + failures);
  process.exit(failures > 0 ? 1 : 0);
})();