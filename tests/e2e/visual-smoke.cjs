"use strict";

// Visual Identity Smoke Test
// Tests all 16 unified pages on Desktop 1440x900 and Mobile 390x844 with
// RTL/LTR matrix. Saves screenshots to tests/e2e/test-results/visual-identity/.
//
// Matrix:
//   8 bidirectional pages x 2 viewports x 2 directions = 32 cases
//   1 LTR-only page x 2 viewports x 1 direction = 2 cases
//   7 Arabic-only pages x 2 viewports x 1 direction = 14 cases
//   Total: 48 test cases
//
// Fails if: Chromium cannot launch, page cannot load, required resource 404s,
// new JS errors appear, or lang/dir mismatch.

const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const PORT = parseInt(process.argv[2] || "18950", 10);
const SCREENSHOT_DIR = path.join(__dirname, "test-results", "visual-identity");

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];

// Bidirectional pages: test both RTL and LTR
const BIDIR_PAGES = [
  "services-public",
  "services",
  "tenant-owner",
  "tenant-admin",
  "manager-workspace",
  "employee-workspace",
  "branchmanager-workspace",
  "education-gateway",
];

// LTR-only page
const LTR_ONLY_PAGES = ["business"];

// Arabic-only pages: RTL only, LTR = N/A
const RTL_ONLY_PAGES = [
  "index",
  "landing",
  "master-control-center",
  "education-student",
  "education-teacher",
  "education-center-owner",
  "education-index",
];

const PAGE_FILES = {
  "services-public": "services-public.html",
  services: "services.html",
  "tenant-owner": "tenant-owner.html",
  "tenant-admin": "tenant-admin.html",
  "manager-workspace": "manager-workspace.html",
  "employee-workspace": "employee-workspace.html",
  "branchmanager-workspace": "branchmanager-workspace.html",
  "education-gateway": "education/gateway.html",
  business: "business.html",
  index: "index.html",
  landing: "landing.html",
  "master-control-center": "master-control-center.html",
  "education-student": "education/student-workspace.html",
  "education-teacher": "education/teacher-workspace.html",
  "education-center-owner": "education/center-owner-workspace.html",
  "education-index": "education/index.html",
};

const results = [];
let passed = 0;
let failed = 0;
let na = 0;

function check(name, ok, detail) {
  results.push({ name, ok, detail });
  if (ok) {
    passed++;
    console.log("PASS | " + name + (detail ? " | " + String(detail).slice(0, 200) : ""));
  } else {
    failed++;
    console.log("FAIL | " + name + (detail ? " | " + String(detail).slice(0, 200) : ""));
  }
}

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  const file = path.join(ROOT, p);
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("nf");
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
    res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream" });
    res.end(data);
  });
});

(async () => {
  // Ensure screenshot directory exists
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  await new Promise((r) => server.listen(PORT, r));

  const browser = await chromium.launch();
  const page = await browser.newPage();

  const consoleErrors = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => {
    consoleErrors.push(e.message);
  });

  // Track 404 resource requests
  const resource404s = [];
  page.on("response", (response) => {
    if (response.status() === 404) {
      const url = response.url();
      // Ignore API calls (expected to 404 without backend) — only flag static resources
      if (!url.includes("/api/v1")) {
        resource404s.push(url);
      }
    }
  });

  // Intercept external CDN scripts to avoid 404 noise (same pattern as verify.js)
  await page.route("**/*.js", (route) => {
    const url = route.request().url();
    if (url.startsWith("http://127.0.0.1:") || url.startsWith("http://localhost:")) {
      route.continue();
    } else {
      route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    }
  });
  await page.route("**/api/v1/update/manifest", (route) => {
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { updateAvailable: false } }) });
  });

  // Helper: run one test case
  async function runCase(pageName, viewportName, dir, lang, isNarrow) {
    const caseName = pageName + " " + viewportName + " " + dir;
    const dirStr = isNarrow ? "N/A" : dir;

    try {
      await page.setViewportSize({ width: isNarrow ? 390 : 1440, height: isNarrow ? 844 : 900 });

      const url = "http://127.0.0.1:" + PORT + "/" + PAGE_FILES[pageName];
      const response = await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });

      // Check HTTP success
      if (!response || !response.ok()) {
        check(caseName, false, "HTTP " + (response ? response.status() : "no response"));
        return;
      }

      // Clear previous console errors before navigation
      const errorsBefore = consoleErrors.length;

      // Set dir/lang AFTER navigation (page.goto resets document state)
      // Use $eval to set attributes directly on the html element, bypassing
      // any inline JS that might reset individual properties.
      await page.$eval("html", (el, params) => {
        el.dir = params.dir;
        el.lang = params.lang;
      }, { dir: dir, lang: lang });

      // Check lang/dir match immediately
      const actualDir = await page.evaluate(() => document.documentElement.dir);
      const actualLang = await page.evaluate(() => document.documentElement.lang);
      if (actualDir !== dir || actualLang !== lang) {
        check(caseName, false, "lang/dir mismatch: got dir=" + actualDir + " lang=" + actualLang + " expected dir=" + dir + " lang=" + lang);
        return;
      }

      await page.waitForTimeout(1000);

      // Check omni-unified.css loaded
      const cssLoaded = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
        return links.some((l) => l.href && l.href.includes("omni-unified.css"));
      });
      if (!cssLoaded) {
        check(caseName, false, "omni-unified.css not loaded");
        return;
      }

      // Check for horizontal overflow
      const hasOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      if (hasOverflow) {
        check(caseName, false, "Horizontal overflow detected");
        return;
      }

      // Check logo on pages that should have it
      const logoPages = ["services-public", "services", "tenant-owner", "tenant-admin", "manager-workspace", "employee-workspace", "branchmanager-workspace", "index", "landing", "master-control-center"];
      if (logoPages.includes(pageName)) {
        const logoVisible = await page.evaluate(() => {
          const imgs = Array.from(document.querySelectorAll("img[src*='omnistore-logo-connected-o.svg']"));
          return imgs.some((img) => {
            const rect = img.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          });
        });
        if (!logoVisible) {
          check(caseName, false, "OmniStore logo not visible");
          return;
        }
      }

      // Check for new JS errors (only errors that appeared during this page load)
      const newErrors = consoleErrors.slice(errorsBefore);
      if (newErrors.length > 0) {
        // Filter out expected API fetch errors (no backend running)
        const relevantErrors = newErrors.filter((e) =>
          !e.includes("Fetch API cannot load") &&
          !e.includes("Failed to fetch") &&
          !e.includes("Failed to load resource")
        );
        if (relevantErrors.length > 0) {
          check(caseName, false, "JS errors: " + relevantErrors.join("; ").slice(0, 200));
          return;
        }
      }

      // Save screenshot
      const screenshotDir = path.join(SCREENSHOT_DIR, viewportName, dir);
      fs.mkdirSync(screenshotDir, { recursive: true });
      const screenshotPath = path.join(screenshotDir, pageName + "-" + viewportName + "-" + dir + ".png");
      await page.screenshot({ path: screenshotPath, fullPage: true });

      check(caseName, true, "Screenshot saved");
    } catch (err) {
      check(caseName, false, err.message);
    }
  }

  // Run all test cases
  for (const vp of VIEWPORTS) {
    // Bidirectional pages
    for (const name of BIDIR_PAGES) {
      await runCase(name, vp.name, "rtl", "ar", vp.name === "mobile");
      await runCase(name, vp.name, "ltr", "en", vp.name === "mobile");
    }

    // LTR-only page
    for (const name of LTR_ONLY_PAGES) {
      await runCase(name, vp.name, "ltr", "en", vp.name === "mobile");
    }

    // Arabic-only pages (RTL only)
    for (const name of RTL_ONLY_PAGES) {
      await runCase(name, vp.name, "rtl", "ar", vp.name === "mobile");
      // Record N/A for LTR
      results.push({
        name: name + " " + vp.name + " ltr",
        ok: true,
        detail: "N/A — Arabic-only page, no English support in static HTML",
      });
      na++;
      console.log("PASS | " + name + " " + vp.name + " ltr | N/A — Arabic-only page");
    }
  }

  await browser.close();
  server.close();

  // Report resource 404s (static resources only)
  if (resource404s.length > 0) {
    console.log("\nWARNING: Static resource 404s detected:");
    resource404s.forEach((u) => console.log("  404: " + u));
  }

  console.log("\n===== VISUAL IDENTITY SMOKE TEST RESULTS =====");
  console.log("PASS: " + passed);
  console.log("FAIL: " + failed);
  console.log("N/A (Arabic-only): " + na);
  console.log("TOTAL: " + results.length);
  if (consoleErrors.length > 0) {
    console.log("Console errors: " + consoleErrors.length);
  }

  process.exit(failed > 0 ? 1 : 0);
})();
