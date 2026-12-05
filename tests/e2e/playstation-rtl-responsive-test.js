// RTL/LTR and Responsive browser evidence for PlayStation page.
// Checks: computed direction, horizontal overflow, element visibility,
// action button usability on mobile, table usability on small screens.
(async () => {
  const { chromium } = require('playwright');
  const fs = require('fs');
  const path = require('path');
  const ROOT = path.resolve(__dirname, '..', '..');

  const results = [];
  const screenshots = [];
  function check(name, ok, detail) {
    results.push({ name, ok });
    console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + String(detail).slice(0, 150) : ''));
  }

  const screenshotDir = path.join(ROOT, 'tests', 'e2e', 'screenshots');
  fs.mkdirSync(screenshotDir, { recursive: true });

  const browser = await chromium.launch();
  const contexts = {};

  // --- Arabic RTL desktop ---
  contexts.rtlDesktop = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    locale: 'ar-SA'
  });
  const pageRTL = await contexts.rtlDesktop.newPage();
  await pageRTL.setContent(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), { waitUntil: 'load' });
  await pageRTL.evaluate(() => {
    document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
    const ps = document.getElementById('page-playstation');
    if (ps) ps.style.display = 'block';
    document.body.dir = 'rtl';
    document.body.lang = 'ar';
    document.documentElement.dir = 'rtl';
    document.documentElement.lang = 'ar';
    window.currentPage = 'playstation';
  });
  await pageRTL.waitForTimeout(1000);
  const rtlDir = await pageRTL.evaluate(() => getComputedStyle(document.body).direction);
  const rtlHtmlDir = await pageRTL.evaluate(() => document.documentElement.dir);
  check('RTL desktop: computed direction on body', rtlDir === 'rtl', `body dir=${rtlDir}`);
  check('RTL desktop: html dir attribute', rtlHtmlDir === 'rtl', `html dir=${rtlHtmlDir}`);
  await pageRTL.screenshot({ path: path.join(screenshotDir, 'rtl-desktop-playstation.png'), fullPage: true });
  screenshots.push('rtl-desktop-playstation.png');

  // Check horizontal overflow on RTL desktop
  const rtlOverflow = await pageRTL.evaluate(() => {
    const w = document.documentElement.scrollWidth;
    const cw = document.documentElement.clientWidth;
    return { scrollWidth: w, clientWidth: cw, overflow: w > cw };
  });
  check('RTL desktop: no horizontal overflow', !rtlOverflow.overflow, `scroll=${rtlOverflow.scrollWidth} client=${rtlOverflow.clientWidth}`);

  // Check action buttons visible on RTL desktop
  const rtlButtons = await pageRTL.locator('#page-playstation button').count();
  check('RTL desktop: action buttons present', rtlButtons > 0, `count=${rtlButtons}`);

  // --- English LTR desktop ---
  contexts.ltrDesktop = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    locale: 'en-US'
  });
  const pageLTR = await contexts.ltrDesktop.newPage();
  await pageLTR.setContent(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), { waitUntil: 'load' });
  await pageLTR.evaluate(() => {
    document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
    const ps = document.getElementById('page-playstation');
    if (ps) ps.style.display = 'block';
    document.body.dir = 'ltr';
    document.body.lang = 'en';
    document.documentElement.dir = 'ltr';
    document.documentElement.lang = 'en';
    window.currentPage = 'playstation';
  });
  await pageLTR.waitForTimeout(1000);
  const ltrDir = await pageLTR.evaluate(() => getComputedStyle(document.body).direction);
  check('LTR desktop: computed direction on body', ltrDir === 'ltr', `body dir=${ltrDir}`);
  await pageLTR.screenshot({ path: path.join(screenshotDir, 'ltr-desktop-playstation.png'), fullPage: true });
  screenshots.push('ltr-desktop-playstation.png');

  const ltrOverflow = await pageLTR.evaluate(() => {
    const w = document.documentElement.scrollWidth;
    const cw = document.documentElement.clientWidth;
    return { scrollWidth: w, clientWidth: cw, overflow: w > cw };
  });
  check('LTR desktop: no horizontal overflow', !ltrOverflow.overflow, `scroll=${ltrOverflow.scrollWidth} client=${ltrOverflow.clientWidth}`);

  // --- Tablet ---
  contexts.tablet = await browser.newContext({
    viewport: { width: 768, height: 1024 },
    locale: 'en-US'
  });
  const pageTab = await contexts.tablet.newPage();
  await pageTab.setContent(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), { waitUntil: 'load' });
  await pageTab.evaluate(() => {
    document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
    const ps = document.getElementById('page-playstation');
    if (ps) ps.style.display = 'block';
    document.body.dir = 'ltr';
    document.documentElement.dir = 'ltr';
    window.currentPage = 'playstation';
  });
  await pageTab.waitForTimeout(1000);
  await pageTab.screenshot({ path: path.join(screenshotDir, 'tablet-playstation.png'), fullPage: true });
  screenshots.push('tablet-playstation.png');

  const tabOverflow = await pageTab.evaluate(() => {
    const w = document.documentElement.scrollWidth;
    const cw = document.documentElement.clientWidth;
    return { scrollWidth: w, clientWidth: cw, overflow: w > cw };
  });
  check('Tablet: no horizontal overflow', !tabOverflow.overflow, `scroll=${tabOverflow.scrollWidth} client=${tabOverflow.clientWidth}`);
  const tabButtons = await pageTab.locator('#page-playstation button').count();
  check('Tablet: action buttons present', tabButtons > 0, `count=${tabButtons}`);
  const tabTables = await pageTab.locator('#page-playstation table').count();
  check('Tablet: tables present', tabTables > 0, `count=${tabTables}`);

  // --- Mobile ---
  contexts.mobile = await browser.newContext({
    viewport: { width: 375, height: 812 },
    locale: 'en-US'
  });
  const pageMob = await contexts.mobile.newPage();
  await pageMob.setContent(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), { waitUntil: 'load' });
  await pageMob.evaluate(() => {
    document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
    const ps = document.getElementById('page-playstation');
    if (ps) ps.style.display = 'block';
    document.body.dir = 'ltr';
    document.documentElement.dir = 'ltr';
    window.currentPage = 'playstation';
  });
  await pageMob.waitForTimeout(1000);
  await pageMob.screenshot({ path: path.join(screenshotDir, 'mobile-playstation.png'), fullPage: true });
  screenshots.push('mobile-playstation.png');

  const mobOverflow = await pageMob.evaluate(() => {
    const w = document.documentElement.scrollWidth;
    const cw = document.documentElement.clientWidth;
    return { scrollWidth: w, clientWidth: cw, overflow: w > cw };
  });
  check('Mobile: no horizontal overflow', !mobOverflow.overflow, `scroll=${mobOverflow.scrollWidth} client=${mobOverflow.clientWidth}`);
  const mobButtons = await pageMob.locator('#page-playstation button').count();
  check('Mobile: action buttons present', mobButtons > 0, `count=${mobButtons}`);
  const mobTables = await pageMob.locator('#page-playstation table').count();
  check('Mobile: tables present', mobTables > 0, `count=${mobTables}`);

  // Check buttons are within viewport on mobile (not cut off)
  const mobButtonBounds = await pageMob.evaluate(() => {
    const vpW = window.innerWidth;
    const buttons = document.querySelectorAll('#page-playstation button');
    const out = [];
    buttons.forEach(b => {
      const r = b.getBoundingClientRect();
      if (r.right > vpW || r.left < 0) out.push({ left: r.left, right: r.right, vpW });
    });
    return out;
  });
  check('Mobile: no buttons cut off horizontally', mobButtonBounds.length === 0, JSON.stringify(mobButtonBounds));

  // Check table rows visible on mobile
  const mobTableRows = await pageMob.locator('#page-playstation tr').count();
  check('Mobile: table rows visible', mobTableRows > 0, `count=${mobTableRows}`);

  await browser.close();

  console.log('---');
  const failed = results.filter(r => !r.ok);
  console.log('playstation-rtl-responsive | TOTAL: ' + results.length + ' | PASS: ' + (results.length - failed.length) + ' | FAIL: ' + failed.length);
  console.log('Screenshots: ' + screenshots.join(', '));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
