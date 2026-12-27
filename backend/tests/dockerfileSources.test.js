'use strict';

// The image must contain every backend source folder, or the server crashes at
// start with "Cannot find module".
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const NOT_SHIPPED = new Set(['node_modules', 'tests', 'docs', 'data', 'coverage', 'backups', 'logs', 'scripts']);

test('Dockerfile copies every backend source folder', () => {
  const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf-8');
  const hasJs = (dir) => fs.readdirSync(dir, { withFileTypes: true })
    .some(e => (e.isDirectory() ? hasJs(path.join(dir, e.name)) : e.name.endsWith('.js')));
  const missing = fs.readdirSync(ROOT, { withFileTypes: true })
    .filter(e => e.isDirectory() && !NOT_SHIPPED.has(e.name) && !e.name.startsWith('.') && hasJs(path.join(ROOT, e.name)))
    .map(e => e.name)
    .filter(name => !new RegExp('^COPY ' + name + ' ', 'm').test(dockerfile));
  expect(missing).toEqual([]);
});
