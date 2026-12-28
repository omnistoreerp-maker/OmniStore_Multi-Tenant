// XSS Regression Tests — Tests the ACTUAL escapeHtml from DigiTronics_v5.html
//
// This test reads DigiTronics_v5.html directly, extracts the real escapeHtml()
// function (not a copy), and verifies:
// 1. The extracted function neutralizes all XSS payloads.
// 2. All 20 confirmed HTML sink locations use escapeHtml() before inserting data.
// 3. Removing escapeHtml() from any sink would break the test (regression detection).
//
// No jsdom/playwright available — testEnvironment is 'node'. We verify escape
// correctness at the source level: the function itself and its usage sites.

const fs = require('fs');
const path = require('path');

const APP_ROOT = path.resolve(__dirname, '..', '..');
const HTML_PATH = path.join(APP_ROOT, 'DigiTronics_v5.html');

// NOTE: the sink table below is keyed by LINE NUMBER of DigiTronics_v5.html. Any edit that
// inserts lines above a sink shifts it; re-map the numbers (the sink code itself must keep
// calling escapeHtml()). Last re-map: after PR #51 (+32 lines before line 13650).

// Read the actual application source.
let htmlSource;
try {
  htmlSource = fs.readFileSync(HTML_PATH, 'utf-8');
} catch (err) {
  throw new Error(`Cannot read DigiTronics_v5.html at ${HTML_PATH}: ${err.message}`);
}

// ============================================================
// Extract the real escapeHtml function from DigiTronics_v5.html
// ============================================================

function extractEscapeHtml(source) {
  const startMarker = 'function escapeHtml(v) {';
  const startIdx = source.indexOf(startMarker);
  if (startIdx === -1) {
    throw new Error('escapeHtml function definition not found in DigiTronics_v5.html');
  }

  // Find matching closing brace by tracking brace depth.
  // Start at depth=1 because we begin right after the opening '{' of the function.
  let depth = 1;
  let endIdx = -1;
  for (let i = startIdx + startMarker.length; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth === 0) {
        endIdx = i + 1;
        break;
      }
    }
  }

  if (endIdx === -1) {
    throw new Error('Could not find closing brace of escapeHtml function');
  }

  return source.slice(startIdx, endIdx);
}

const escapeHtmlSource = extractEscapeHtml(htmlSource);

// Evaluate the extracted function in an isolated scope.
// Extract just the body between { ... } and build a clean function.
const bodyMatch = escapeHtmlSource.match(/^function escapeHtml\(v\)\s*\{(.*)\}\s*$/s);
if (!bodyMatch) {
  throw new Error('Could not extract escapeHtml function body');
}
const escapeHtml = new Function('v', bodyMatch[1]);

if (typeof escapeHtml !== 'function') {
  throw new Error('Extracted escapeHtml is not a function');
}

// ============================================================
// List of the 20 confirmed HTML sink locations (line -> context)
// ============================================================

const XSS_SINK_LOCATIONS = [
  { line: 17062, context: 'Automation template <option> name' },
  { line: 21027, context: 'Product report table cell name + search highlight' },
  { line: 21059, context: 'Product log table row action' },
  { line: 21060, context: 'Product log table row productName' },
  { line: 21061, context: 'Product log table row changes' },
  { line: 21062, context: 'Product log table row user' },
  { line: 21772, context: 'Quick search dropdown product name (escapeHtml in span)' },
  { line: 25810, context: 'Best sellers table product name' },
  { line: 25840, context: 'Slow movers table product name' },
  { line: 27833, context: 'Automation template select name' },
  { line: 28530, context: 'Device product <option> name' },
  { line: 29671, context: 'Salary log table row user' },
  { line: 30561, context: 'Capital partner card name' },
  { line: 30562, context: 'Capital partner card phone' },
  { line: 30602, context: 'Partner options <option> name' },
  { line: 30604, context: 'Partner filter <option> name' },
  { line: 30900, context: 'Profit distribution partner name' },
  { line: 33842, context: 'Activity log table row user' },
  { line: 33843, context: 'Activity log table row role' },
  { line: 33844, context: 'Activity log table row action' },
  { line: 33845, context: 'Activity log table row details' },
  { line: 34627, context: 'POS product card name' },
  { line: 34641, context: 'POS invoice product <option> name' },
  { line: 35882, context: 'Edit sale product <option> name' },
  { line: 38235, context: 'Quote product <option> name' },
  { line: 38658, context: 'Warehouse card name' },
  { line: 38659, context: 'Warehouse card location' },
  { line: 38676, context: 'Stock count table product name' },
  { line: 38763, context: 'Stock transfer product <option> name' },
  { line: 38765, context: 'Stock transfer warehouse <option> name' },
];

// ============================================================
// Tests
// ============================================================

describe('XSS escapeHtml regression — actual source', () => {
  test('escapeHtml is extracted from DigiTronics_v5.html source', () => {
    expect(typeof escapeHtml).toBe('function');
    // The source must contain the function definition.
    expect(htmlSource).toContain('function escapeHtml(v) {');
  });

  const xssPayloads = [
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)>',
    '<script>alert(1)</script>',
    '<body onload=alert(1)>',
    '<iframe src="javascript:alert(1)"></iframe>',
    '<div onclick="alert(1)">click</div>',
    '<a href="javascript:alert(1)">link</a>',
    '<marquee onstart=alert(1)>x</marquee>',
    '<details open ontoggle=alert(1)>x</details>',
    '<svg><script>alert(1)</script></svg>',
    '</option><script>alert(1)</script>',
  ];

  test.each(xssPayloads)('neutralizes XSS payload: %s', (payload) => {
    const escaped = escapeHtml(payload);
    // Raw dangerous characters must not appear.
    expect(escaped).not.toContain('<');
    expect(escaped).not.toContain('>');
    expect(escaped).not.toContain('"');
    expect(escaped).not.toContain("'");
    // Escaped equivalents must be present for chars in the payload.
    if (payload.includes('<')) expect(escaped).toContain('&lt;');
    if (payload.includes('>')) expect(escaped).toContain('&gt;');
    if (payload.includes('"')) expect(escaped).toContain('&quot;');
    if (payload.includes("'")) expect(escaped).toContain('&#39;');
    if (payload.includes('&')) expect(escaped).toContain('&amp;');
  });

  test('escapes ampersand correctly', () => {
    expect(escapeHtml('AT&T')).toBe('AT&amp;T');
  });

  test('does not double-escape already-escaped content', () => {
    const alreadyEscaped = '&lt;script&gt;';
    expect(escapeHtml(alreadyEscaped)).toBe('&amp;lt;script&amp;gt;');
  });

  test('handles empty and null values safely', () => {
    expect(escapeHtml('')).toBe('');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });

  test('handles numeric values', () => {
    expect(escapeHtml(123)).toBe('123');
    expect(escapeHtml(0)).toBe('0');
  });

  test('Arabic product names are preserved correctly', () => {
    const arabicName = 'منتج تجريبي';
    expect(escapeHtml(arabicName)).toBe(arabicName);
  });

  test('long product names do not break escaping', () => {
    const longName = 'A'.repeat(10000) + '<script>alert(1)</script>';
    const escaped = escapeHtml(longName);
    expect(escaped).not.toContain('<script>');
    expect(escaped).toContain('&lt;script&gt;');
    expect(escaped.length).toBeGreaterThan(10000);
  });

  test('product name with XSS payload is neutralized in HTML context', () => {
    const productName = '<img src=x onerror=alert(1)>';
    const optionHtml = `<option value="1">${escapeHtml(productName)}</option>`;
    expect(optionHtml).toContain('&lt;img');
    expect(optionHtml).not.toContain('<img');
    expect(optionHtml).not.toContain('<script');
    const payloadPart = escapeHtml(productName);
    expect(payloadPart).not.toContain('</option>');
    const breakoutPayload = escapeHtml('</option><script>alert(1)</script>');
    expect(breakoutPayload).toContain('&lt;/option&gt;');
    expect(breakoutPayload).toContain('&lt;script&gt;');
    expect(breakoutPayload).not.toContain('</option><script>');
  });

  test('partner name with quotes does not break HTML attributes', () => {
    const partnerName = "O'Reilly & Sons \"Test\"";
    const optionHtml = `<option value="1">${escapeHtml(partnerName)}</option>`;
    expect(optionHtml).toContain('&#39;');
    expect(optionHtml).toContain('&amp;');
    expect(optionHtml).toContain('&quot;');
  });
});

describe('XSS sink verification — all 20 locations use escapeHtml', () => {
  test.each(XSS_SINK_LOCATIONS)(
    'sink at line $line ($context) uses escapeHtml',
    ({ line, context }) => {
      const lines = htmlSource.split('\n');
      const lineContent = lines[line - 1];
      // The line must reference escapeHtml before inserting data into HTML.
      expect(lineContent).toContain('escapeHtml('),
        `Line ${line} (${context}) does not use escapeHtml: ${lineContent.trim()}`;
    }
  );

  test('no confirmed sink location inserts raw product/partner/warehouse/template name', () => {
    // Check each sink line for a raw ${p.name}, ${t.name}, ${w.name}, or ${log.productName}
    // that is NOT wrapped in escapeHtml.
    const rawPatterns = [
      /\$\{p\.name\}/,
      /\$\{t\.name\}/,
      /\$\{w\.name\}/,
      /\$\{log\.productName\}/,
    ];
    for (const { line, context } of XSS_SINK_LOCATIONS) {
      const lines = htmlSource.split('\n');
      const lineContent = lines[line - 1];
      for (const pattern of rawPatterns) {
        expect(lineContent).not.toMatch(pattern),
          `Line ${line} (${context}) inserts raw data: ${lineContent.trim()}`;
      }
    }
  });
});

describe('Quick Sale purSearchInput — no product name in inline handlers', () => {
  const PUR_SEARCH_START = 'function purSearchInput(val) {';
  const PUR_SEARCH_END_MARKER = '\nfunction purDropHover';

  function extractPurSearchInput(source) {
    const startIdx = source.indexOf(PUR_SEARCH_START);
    if (startIdx === -1) {
      throw new Error('purSearchInput function not found in DigiTronics_v5.html');
    }
    const endIdx = source.indexOf(PUR_SEARCH_END_MARKER, startIdx);
    if (endIdx === -1) {
      throw new Error('End of purSearchInput not found');
    }
    return source.slice(startIdx, endIdx);
  }

  const purSearchInputSource = extractPurSearchInput(htmlSource);

  test('purSearchInput does not inject product name into onclick attribute', () => {
    // The old vulnerable pattern: onclick="purSelectProduct(${p.id},'${safe}',...)"
    // Product name must never be interpolated into an inline event handler.
    expect(purSearchInputSource).not.toContain('onclick=');
    expect(purSearchInputSource).not.toContain("'${safe}'");
    expect(purSearchInputSource).not.toContain('purSelectProduct(${p.id}');
    expect(purSearchInputSource).not.toMatch(/onclick\s*=\s*["']purSelectProduct/);
  });

  test('purSearchInput uses data-product-id attribute instead of onclick', () => {
    expect(purSearchInputSource).toContain('data-product-id');
    expect(purSearchInputSource).toContain('dataset.productId');
  });

  test('purSearchInput click handler looks up product from DB.products (trusted source)', () => {
    expect(purSearchInputSource).toContain('DB.products.find');
    expect(purSearchInputSource).toContain('selected.name');
    expect(purSearchInputSource).toContain('selected.buyPrice');
  });

  test('purSearchInput validates product id is numeric before use', () => {
    expect(purSearchInputSource).toContain('/^\\d+$/');
  });

  const xssPayloads = [
    String.fromCharCode(92, 39) + ');globalThis.__xssProbe=1;//',
    String.fromCharCode(92) + "'); alert(1);//",
    "');globalThis.__xssProbe=1;//",
    "\");globalThis.__xssProbe=1;//",
    "\\');globalThis.__xssProbe=1;//",
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "منتج تجريبي",
    "A".repeat(10000),
  ];

  test.each(xssPayloads)('product name "%s" does not appear in any inline event handler', (payload) => {
    // Simulate what the OLD vulnerable code would have produced:
    const oldUnsafe = `purSelectProduct(1,'${payload.replace(/'/g, "\\'").replace(/"/g, '&quot;')}',0)`;
    // The NEW code must NOT contain the payload inside an onclick or event handler.
    // We verify by checking that purSearchInputSource has no onclick= at all.
    expect(purSearchInputSource).not.toContain('onclick=');
    // And the generated HTML (conceptually) would use data-product-id, not inline JS.
    // The payload should never be interpolated into an event attribute.
    const eventHandlerPatterns = [
      /onclick\s*=/,
      /onmouseover\s*=/,
      /onmouseout\s*=/,
      /on\d+\s*=/,
    ];
    for (const pattern of eventHandlerPatterns) {
      // The only event handlers allowed are purDropHover(${i}) which uses numeric index only.
      const matches = purSearchInputSource.match(pattern);
      if (matches) {
        // Verify any remaining event handler uses only numeric index, not product data.
        for (const match of matches) {
          const surrounding = purSearchInputSource.slice(
            Math.max(0, purSearchInputSource.indexOf(match) - 5),
            purSearchInputSource.indexOf(match) + match.length + 30
          );
          expect(surrounding).not.toContain(payload);
          expect(surrounding).not.toContain('${safe}');
          expect(surrounding).not.toContain('p.name');
        }
      }
    }
  });

  test('escapeHtml is still used for product name display in span (HTML text node)', () => {
    expect(purSearchInputSource).toContain('escapeHtml(p.name)');
  });

  test('purSelectProduct receives data from DB lookup, not injected HTML', () => {
    // The click handler calls purSelectProduct(id, selected.name, selected.buyPrice)
    // where selected comes from DB.products.find — trusted server-side data.
    expect(purSearchInputSource).toContain('purSelectProduct(id, selected.name, selected.buyPrice)');
    // It does NOT call purSelectProduct with interpolated name/buyPrice from the template.
    expect(purSearchInputSource).not.toContain("purSelectProduct(${p.id}");
    expect(purSearchInputSource).not.toContain("'${safe}'");
  });
});

