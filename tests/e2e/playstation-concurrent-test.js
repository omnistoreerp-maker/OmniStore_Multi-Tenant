// PlayStation concurrent session protection test — real concurrent start requests.
// Verifies AsyncLock serializes two start requests on the same device so that
// only one active session can exist per device at a time.
(async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const ROOT = path.resolve(__dirname, '..', '..');
  const jwt = require(path.join(ROOT, 'backend', 'utils', 'jwt'));

  process.env.JWT_SECRET = 'concurrent-test-secret';
  process.env.ENABLE_BRANCH_ISOLATION = 'true';
  process.env.NODE_ENV = 'test';
  process.env.DIGITRONICS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-concurrent-'));
  process.env.AUTH_REQUIRED = 'true';
  process.env.LOG_FILE = '';

  const results = [];
  function check(name, ok, detail) {
    results.push({ name, ok });
    console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + String(detail).slice(0, 200) : ''));
  }

  const app = require(path.join(ROOT, 'backend', 'server.js'));
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });

  const usersService = require(path.join(ROOT, 'backend', 'services', 'users.service'));
  const devicesService = require(path.join(ROOT, 'backend', 'services', 'playstationDevices.service'));
  const sessionsService = require(path.join(ROOT, 'backend', 'services', 'playstationSessions.service'));
  const storageAdapter = require(path.join(ROOT, 'backend', 'repositories', 'storageAdapter'));

  const actor = { id: 'conc-op', username: 'concOperator', role: 'Manager', tenantId: 'tenantA' };
  const token = jwt.signAccessToken({ id: 'conc-op', username: 'concOperator', role: 'Manager', tenantId: 'tenantA' });
  const tenantContext = { tenantId: 'tenantA' };
  const branchId = 'A1';

  // ---- Scenario 1: Two distinct sessions, same device, concurrent start ----
  const devRes = await devicesService.create({
    data: { platform: 'ps5', model: 'PS5 Slim', display_name: 'Concurrent Device', network_address: '192.168.1.99', tenant_id: 'tenantA', branch_id: 'A1' },
    tenantContext, branchId, actor
  });
  check('Device created', devRes.device && devRes.device.id, devRes.device && devRes.device.id);
  const deviceId = devRes.device.id;

  const sessRes1 = await sessionsService.create({
    data: { device_id: deviceId, customer_id: 'cust-conc-1', platform: 'ps5', duration_minutes: 60, tenant_id: 'tenantA', branch_id: 'A1' },
    tenantContext, branchId, actor
  });
  const sessRes2 = await sessionsService.create({
    data: { device_id: deviceId, customer_id: 'cust-conc-2', platform: 'ps5', duration_minutes: 60, tenant_id: 'tenantA', branch_id: 'A1' },
    tenantContext, branchId, actor
  });
  check('Two pending sessions created on same device', sessRes1.session && sessRes2.session && sessRes1.session.id !== sessRes2.session.id, `${sessRes1.session.id} vs ${sessRes2.session.id}`);
  const sessionId1 = sessRes1.session.id;
  const sessionId2 = sessRes2.session.id;

  const startOpts1 = { id: sessionId1, tenantContext, branchId, actor };
  const startOpts2 = { id: sessionId2, tenantContext, branchId, actor };
  const [r1, r2] = await Promise.all([
    sessionsService.start(startOpts1),
    sessionsService.start(startOpts2)
  ]);

  const successes = [r1, r2].filter(r => !r.error).length;
  const failures = [r1, r2].filter(r => r.error).length;
  check('Concurrent start: exactly 1 succeeds', successes === 1, `successes=${successes} failures=${failures}`);
  check('Concurrent start: exactly 1 rejected', failures === 1, `failures=${failures}`);
  const rejected = [r1, r2].find(r => r.error);
  check('Rejected request has error', rejected && rejected.error, rejected ? rejected.error : '(none)');

  const activeSessions = sessionsService.list({ tenantContext, branchId }).filter(s => s.device_id === deviceId && s.status === 'active');
  check('Exactly one active session on device', activeSessions.length === 1, `active=${activeSessions.length}`);

  const storageAdapter_ = require(path.join(ROOT, 'backend', 'repositories', 'storageAdapter'));
  const devDb = storageAdapter_.read('playstationDevices');
  const dev = (devDb.devices || []).find(d => d.id === deviceId);
  check('Device is occupied', dev && dev.status === 'occupied', dev ? dev.status : '(none)');

  // Verify no stale state: the rejected session should still be pending
  const sess1 = sessionsService.getById({ id: sessionId1, tenantContext, branchId });
  const sess2 = sessionsService.getById({ id: sessionId2, tenantContext, branchId });
  const statuses = [sess1.status, sess2.status].sort();
  check('One session active, other still pending (no stale state)', statuses[0] === 'active' && statuses[1] === 'pending', JSON.stringify(statuses));

  // Stop the winning session, verify device returns to available
  const winnerId = activeSessions[0].id;
  const stopRes = await sessionsService.stop({ id: winnerId, tenantContext, branchId, actor });
  check('Winning session stopped', stopRes.session && stopRes.session.status === 'completed', stopRes.error || 'ok');
  const devDb2 = storageAdapter_.read('playstationDevices');
  const dev2 = (devDb2.devices || []).find(d => d.id === deviceId);
  check('Device back to available after stop', dev2 && dev2.status === 'available', dev2 ? dev2.status : '(none)');

  // ---- Scenario 2: Two different devices, both can start independently ----
  // Create a fresh session on device A (sessionId1 was already completed in Scenario 1)
  const sessResA = await sessionsService.create({
    data: { device_id: deviceId, customer_id: 'cust-conc-a2', platform: 'ps5', duration_minutes: 60, tenant_id: 'tenantA', branch_id: 'A1' },
    tenantContext, branchId, actor
  });
  const sessionIdA2 = sessResA.session.id;

  const devResB = await devicesService.create({
    data: { platform: 'ps5', model: 'PS5 Slim', display_name: 'Concurrent Device B', network_address: '192.168.1.100', tenant_id: 'tenantA', branch_id: 'A1' },
    tenantContext, branchId, actor
  });
  const deviceIdB = devResB.device.id;
  const sessResB = await sessionsService.create({
    data: { device_id: deviceIdB, customer_id: 'cust-conc-b', platform: 'ps5', duration_minutes: 60, tenant_id: 'tenantA', branch_id: 'A1' },
    tenantContext, branchId, actor
  });
  const sessionIdB = sessResB.session.id;

  // Start session on device A and device B concurrently
  const startOptsA = { id: sessionIdA2, tenantContext, branchId, actor };
  const startOptsB = { id: sessionIdB, tenantContext, branchId, actor };
  const [rA, rB] = await Promise.all([
    sessionsService.start(startOptsA),
    sessionsService.start(startOptsB)
  ]);
  check('Different devices: both sessions can start concurrently', !rA.error && !rB.error, `A: ${rA.error || 'ok'} B: ${rB.error || 'ok'}`);
  const activeAB = sessionsService.list({ tenantContext, branchId }).filter(s => (s.device_id === deviceId || s.device_id === deviceIdB) && s.status === 'active');
  check('Two active sessions on two different devices', activeAB.length === 2, `active=${activeAB.length}`);

  // Cleanup: stop both active sessions
  await sessionsService.stop({ id: sessionIdA2, tenantContext, branchId, actor });
  await sessionsService.stop({ id: sessionIdB, tenantContext, branchId, actor });

  server.close();
  console.log('---');
  const failed = results.filter(r => !r.ok);
  console.log('playstation-concurrent | TOTAL: ' + results.length + ' | PASS: ' + (results.length - failed.length) + ' | FAIL: ' + failed.length);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
