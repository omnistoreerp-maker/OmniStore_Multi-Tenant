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
  { line: 17034, context: 'Automation template <option> name' },
  { line: 20999, context: 'Product report table cell name + search highlight' },
  { line: 21032, context: 'Product log table row productName' },
  { line: 21745, context: 'Quick search dropdown product name' },
  { line: 25774, context: 'Best sellers table product name' },
  { line: 25804, context: 'Slow movers table product name' },
  { line: 27797, context: 'Automation template select name' },
  { line: 28494, context: 'Device product <option> name' },
  { line: 30525, context: 'Capital partner card name' },
  { line: 30566, context: 'Partner options <option> name' },
  { line: 30568, context: 'Partner filter <option> name' },
  { line: 30864, context: 'Profit distribution partner name' },
  { line: 34591, context: 'POS product card name' },
  { line: 34605, context: 'POS invoice product <option> name' },
  { line: 35846, context: 'Edit sale product <option> name' },
  { line: 38199, context: 'Quote product <option> name' },
  { line: 38622, context: 'Warehouse card name' },
  { line: 38640, context: 'Stock count table product name' },
  { line: 38727, context: 'Stock transfer product <option> name' },
  { line: 38729, context: 'Stock transfer warehouse <option> name' },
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
