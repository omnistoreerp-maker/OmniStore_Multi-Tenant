'use strict';

// The frontend is public: it must never ship accounts with literal passwords.
const fs = require('fs');
const path = require('path');

describe.each(['index.html', 'DigiTronics_v5.html'])('%s ships no built-in credentials', (file) => {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf-8');

  test('no user object literal carries a password', () => {
    const hits = source.split('\n').filter(l => /username\s*:\s*['"][^'"]+['"]\s*,\s*password\s*:\s*['"][^'"]+['"]/.test(l));
    expect(hits.length).toBe(0);
  });

  test('loading keeps a user-chosen password and does not re-seed accounts', () => {
    const fn = new Function(source.match(/function stripShippedPasswords[\s\S]*?(?=function loadDB)/)[0] + 'return stripShippedPasswords;')();
    const own = { username: 'admin', password: 'my-own-Passw0rd' };
    expect(fn([own])).toEqual([own]);
    expect(source).toMatch(/const systemUsernames = \[\];/);
  });
});
