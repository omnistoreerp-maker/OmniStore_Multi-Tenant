'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'backup-data.js');
const made = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-')); made.push(d); return d; };
const run = (...a) => { const r = spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf-8' }); return { code: r.status, out: r.stdout + r.stderr }; };
const read = (d, f) => fs.readFileSync(path.join(d, f), 'utf-8');

function setup() {
  const data = tmp();
  const out = tmp();
  fs.writeFileSync(path.join(data, 'sales.json'), '{"invoices":[{"id":"S1"}]}');
  fs.mkdirSync(path.join(data, 'uploads'));
  fs.writeFileSync(path.join(data, 'uploads', 'a.txt'), 'file');
  const Database = require('better-sqlite3');
  const db = new Database(path.join(data, 'tokenStore.sqlite'));
  db.exec('create table t(v text); insert into t values (\'keep\')');
  db.close();
  return { data, out };
}
const newest = (out) => path.join(out, fs.readdirSync(out).sort().pop());

afterAll(() => made.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

describe('backup-data.js', () => {
  test('backup, verify and restore round trip (json, nested file, sqlite)', () => {
    const { data, out } = setup();
    expect(run('backup', '--data-dir', data, '--out', out).code).toBe(0);
    const from = newest(out);
    expect(run('verify', '--from', from).code).toBe(0);
    fs.writeFileSync(path.join(data, 'sales.json'), '{"invoices":[]}');
    fs.rmSync(path.join(data, 'uploads', 'a.txt'));
    const res = run('restore', '--data-dir', data, '--from', from, '--apply', '--confirm-server-stopped');
    expect(res.code).toBe(0);
    expect(read(data, 'sales.json')).toBe('{"invoices":[{"id":"S1"}]}');
    expect(read(data, 'uploads/a.txt')).toBe('file');
    const Database = require('better-sqlite3');
    const db = new Database(path.join(data, 'tokenStore.sqlite'), { readonly: true });
    expect(db.prepare('select v from t').get().v).toBe('keep');
    db.close();
    const [safety] = fs.readdirSync(path.join(data, 'backups'));
    expect(read(data, path.join('backups', safety, 'sales.json'))).toBe('{"invoices":[]}');
  });

  test('restore is a dry run by default and --apply needs the confirmation', () => {
    const { data, out } = setup();
    run('backup', '--data-dir', data, '--out', out);
    const from = newest(out);
    fs.writeFileSync(path.join(data, 'sales.json'), '{"changed":true}');
    expect(run('restore', '--data-dir', data, '--from', from).code).toBe(0);
    expect(run('restore', '--data-dir', data, '--from', from, '--apply').code).not.toBe(0);
    expect(read(data, 'sales.json')).toBe('{"changed":true}');
  });

  test('a tampered backup is rejected and nothing is written', () => {
    const { data, out } = setup();
    run('backup', '--data-dir', data, '--out', out);
    const from = newest(out);
    fs.writeFileSync(path.join(from, 'data', 'sales.json'), '{}');
    fs.writeFileSync(path.join(data, 'sales.json'), '{"live":1}');
    expect(run('verify', '--from', from).code).not.toBe(0);
    expect(run('restore', '--data-dir', data, '--from', from, '--apply', '--confirm-server-stopped').code).not.toBe(0);
    expect(read(data, 'sales.json')).toBe('{"live":1}');
  });

  test('refuses path traversal in the manifest', () => {
    const { data, out } = setup();
    run('backup', '--data-dir', data, '--out', out);
    const from = newest(out);
    const m = JSON.parse(read(from, 'manifest.json'));
    m.files.push({ path: '../../evil', size: 1, sha256: 'x' });
    fs.writeFileSync(path.join(from, 'manifest.json'), JSON.stringify(m));
    expect(run('verify', '--from', from).out).toMatch(/unsafe path/);
  });

  test('refuses an output folder inside the data folder and corrupt JSON', () => {
    const { data, out } = setup();
    expect(run('backup', '--data-dir', data, '--out', path.join(data, 'x')).code).not.toBe(0);
    fs.writeFileSync(path.join(data, 'broken.json'), '{');
    expect(run('backup', '--data-dir', data, '--out', out).code).not.toBe(0);
  });

  test('--keep removes only the oldest backups', () => {
    const { data, out } = setup();
    fs.mkdirSync(path.join(out, 'unrelated'));
    for (let i = 0; i < 3; i++) run('backup', '--data-dir', data, '--out', out, '--keep', '2');
    const names = fs.readdirSync(out);
    expect(names.filter(n => n.startsWith('backup-') && !n.endsWith('.partial'))).toHaveLength(2);
    expect(names).toContain('unrelated');
  });
});
