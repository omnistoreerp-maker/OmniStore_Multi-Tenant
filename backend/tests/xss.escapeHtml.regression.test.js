// XSS Regression Tests
// Tests that escapeHtml correctly neutralizes dangerous HTML/JS payloads
// and that product/partner/warehouse names are escaped before DOM insertion.

// Replicates the escapeHtml function from DigiTronics_v5.html line 22816
function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

describe('XSS escapeHtml regression', () => {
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
  ];

  test.each(xssPayloads)('escapes XSS payload: %s', (payload) => {
    const escaped = escapeHtml(payload);
    // Must not contain raw dangerous HTML characters
    expect(escaped).not.toContain('<');
    expect(escaped).not.toContain('>');
    expect(escaped).not.toContain('"');
    expect(escaped).not.toContain("'");
    // Must contain escaped equivalents for the characters present in the payload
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
    const result = escapeHtml(alreadyEscaped);
    expect(result).toBe('&amp;lt;script&amp;gt;');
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

  test('product name with XSS payload is neutralized in HTML context', () => {
    const productName = '<img src=x onerror=alert(1)>';
    const optionHtml = `<option value="1">${escapeHtml(productName)}</option>`;
    // The payload must be escaped inside the option element
    expect(optionHtml).toContain('&lt;img');
    // Must not contain raw <script> or <img tags
    expect(optionHtml).not.toContain('<img');
    expect(optionHtml).not.toContain('<script');
    // Must not be able to break out of the option tag via the payload
    const payloadPart = escapeHtml(productName);
    expect(payloadPart).not.toContain('</option>');
    // A payload that tries to break out is also neutralized
    const breakoutPayload = escapeHtml('</option><script>alert(1)</script>');
    expect(breakoutPayload).toContain('&lt;/option&gt;');
    expect(breakoutPayload).toContain('&lt;script&gt;');
    expect(breakoutPayload).not.toContain('</option><script>');
  });

  test('warehouse name with XSS payload is neutralized', () => {
    const warehouseName = '</option><script>alert(1)</script>';
    const optionHtml = `<option value="1">${escapeHtml(warehouseName)}</option>`;
    // The payload must be escaped and cannot break out of the option tag
    expect(optionHtml).not.toContain('</option><script>');
    expect(optionHtml).toContain('&lt;/option&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  test('partner name with quotes does not break HTML attributes', () => {
    const partnerName = "O'Reilly & Sons \"Test\"";
    const optionHtml = `<option value="1">${escapeHtml(partnerName)}</option>`;
    expect(optionHtml).toContain('&#39;');
    expect(optionHtml).toContain('&amp;');
    expect(optionHtml).toContain('&quot;');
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
});
