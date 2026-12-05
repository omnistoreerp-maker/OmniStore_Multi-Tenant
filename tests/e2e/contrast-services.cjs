"use strict";

// Contrast regression test for services.html — verifies WCAG AA contrast
// on key text/background pairs in both RTL and LTR.
// Uses Playwright + Node built-ins only. No new dependencies.
//
// Runs as part of CI e2e job to prevent P2 regression: split-theme variable
// references in platform/services.css resolving to omni-design.css (dark)
// values on omni-unified.css (light) backgrounds.

const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");

// OS-independent repository root: two levels up from tests/e2e/
const ROOT = path.resolve(__dirname, "../..");
const SERVICES_HTML = path.join(ROOT, "services.html");
const PORT = 18961;

// Verify the target page exists before starting the server.
if (!fs.existsSync(SERVICES_HTML)) {
  console.error(`FATAL: services.html not found at ${SERVICES_HTML}`);
  process.exit(2);
}

function parseRgb(css) {
  if (!css || typeof css !== 'string') return null;
  const m = css.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*[\d.]+)?\s*\)/i);
  if (!m) return null;
  return { r: +m[1], g: +m[2], b: +m[3] };
}

function sRGBLinear(c) {
  c = c / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(c) {
  return 0.2126 * sRGBLinear(c.r) + 0.7152 * sRGBLinear(c.g) + 0.0722 * sRGBLinear(c.b);
}

function contrast(fg, bg) {
  const L1 = luminance(fg);
  const L2 = luminance(bg);
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}

// Each case: { label, fgSel, bgSel, minRatio, isLarge }
// fg/bg derive from the 9 --svc-* tokens aliased in platform/services.css
// to omni-unified.css design tokens:
//
//   --svc-surface-2 -> --omni-surface-alt   (backgrounds)
//   --svc-text      -> --omni-text-primary  (primary text)
//   --svc-text2     -> --omni-text-secondary (secondary text)
//   --svc-border    -> --omni-border        (borders)
//   --svc-primary   -> --omni-primary       (brand/primary)
//   --svc-radius    -> --omni-radius-md     (border radius)
//   --svc-gap       -> --omni-space-md      (spacing)
//   --svc-pad       -> --omni-space-lg      (padding)
//   --svc-shadow-1/2/3 -> --omni-shadow-sm/md/lg (shadows)
//   --svc-dur       -> --omni-transition    (transitions)
const CASES = [
  { label: "body text on body bg", fgSel: "body", bgSel: "body", minRatio: 4.5, isLarge: false },
  { label: "topbar brand name on topbar bg", fgSel: ".brand .name", bgSel: ".topbar", minRatio: 4.5, isLarge: true },
  { label: "page title on page header bg", fgSel: ".page-title", bgSel: ".page-header", minRatio: 4.5, isLarge: true },
  { label: "page subtitle on page header bg", fgSel: ".page-subtitle", bgSel: ".page-header", minRatio: 4.5, isLarge: false },
  { label: "filter label on filters bg", fgSel: ".filter-label", bgSel: ".filters-section", minRatio: 4.5, isLarge: false },
  { label: "service count on services bg", fgSel: ".service-count", bgSel: ".services-section", minRatio: 4.5, isLarge: false },
  { label: "context bar text on context bar bg", fgSel: ".ctx-item", bgSel: ".context-bar", minRatio: 4.5, isLarge: false },
  { label: "btn-logout text on topbar bg", fgSel: ".btn-logout", bgSel: ".topbar", minRatio: 4.5, isLarge: false },
];

async function resolveBg(page, bgSel) {
  // Return resolved background color; if transparent, walk up to nearest
  // non-transparent ancestor (or page background).
  return await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    let node = el;
    while (node && node !== document.documentElement) {
      const s = getComputedStyle(node);
      const bg = s.backgroundColor;
      if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return bg;
      node = node.parentElement;
    }
    return getComputedStyle(document.documentElement).backgroundColor;
  }, bgSel);
}

async function runDir(dir, lang) {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const failures = [];

  const server = http.createServer((req, res) => {
    let u = req.url === "/" ? "/services.html" : decodeURIComponent(req.url.split("?")[0]);
    if (u.startsWith("/")) u = u.slice(1);
    const p = path.join(ROOT, u);
    fs.readFile(p, (err, data) => {
      if (err) { res.writeHead(404); res.end("nf: " + p); return; }
      const ext = path.extname(p).toLowerCase();
      const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };
      res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream" });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(PORT, r));

  try {
    const response = await page.goto(`http://127.0.0.1:${PORT}/services.html`, { waitUntil: "networkidle" });
    if (!response || !response.ok()) {
      failures.push(`page.goto() returned ${response ? response.status() : "no response"} for services.html`);
      return failures;
    }

    await page.waitForTimeout(1000);
    await page.$eval("[data-omni-ui]", (el, p) => { el.dir = p.dir; el.lang = p.lang; }, { dir: dir, lang: lang });
    await page.$eval("html", (el, p) => { el.dir = p.dir; el.lang = p.lang; }, { dir: dir, lang: lang });

    const fgColors = {};
    for (const c of CASES) {
      fgColors[c.label] = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return el ? getComputedStyle(el).color : null;
      }, c.fgSel);
    }

    for (const c of CASES) {
      const fg = parseRgb(fgColors[c.label]);
      if (!fg) {
        console.log(`  [${dir}] ${c.label}: SKIPPED (element not found)`);
        continue;
      }
      const bgCss = await resolveBg(page, c.bgSel);
      const bg = parseRgb(bgCss);
      if (!bg) {
        failures.push(`${c.label}: could not parse background color (bg=${bgCss})`);
        continue;
      }
      const ratio = contrast(fg, bg);
      const pass = ratio >= c.minRatio;
      if (!pass) {
        failures.push(`${c.label}: ${ratio.toFixed(2)}:1 < ${c.minRatio}:1 required (fg=rgb(${fg.r},${fg.g},${fg.b}) bg=rgb(${bg.r},${bg.g},${bg.b}))`);
      }
      console.log(`  [${dir}] ${c.label}: ${ratio.toFixed(2)}:1 ${pass ? "PASS" : "FAIL"} (min ${c.minRatio}:1)`);
    }
  } finally {
    await browser.close();
    server.close();
  }

  return failures;
}

(async () => {
  const allFailures = [];
  for (const [dir, lang] of [["rtl", "ar"], ["ltr", "en"]]) {
    console.log(`=== Contrast check: services.html dir=${dir} lang=${lang} ===`);
    const failures = await runDir(dir, lang);
    for (const f of failures) allFailures.push(`[${dir}] ${f}`);
  }

  console.log("\n=== RESULT ===");
  if (allFailures.length === 0) {
    console.log("ALL CONTRAST CHECKS PASS (WCAG AA)");
    process.exit(0);
  } else {
    console.log("CONTRAST CHECKS FAILED:");
    for (const f of allFailures) console.log("  - " + f);
    process.exit(1);
  }
})();
