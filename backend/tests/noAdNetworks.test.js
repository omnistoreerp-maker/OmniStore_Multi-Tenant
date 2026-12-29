'use strict';

// Auth tokens live in localStorage, so no third-party ad script may run on this
// origin: it could read them and take over accounts.
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf-8');
const AD = /quge5|auqot|ekhay|b3mny|6opo\.com|rtmark|jmosl|094kk|name="monetag"/i;

test.each(['platform.html', 'index.html', 'business.html', 'landing.html', 'backend/server.js'])('%s references no ad network', (file) => {
  expect(read(file)).not.toMatch(AD);
});

test('the dormant ad boundary stays disabled', () => {
  const src = read('platform/monetag.js');
  expect(src).toContain('enabled: false');
  expect(src).toContain('OWNER_INPUT_REQUIRED');
});
