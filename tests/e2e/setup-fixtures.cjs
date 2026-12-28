'use strict';
// E2E test fixture setup — creates users, centers, teachers, students via
// real backend services (not HTTP). Runs against the isolated test data dir.
//
// PORTABLE: DIGITRONICS_DATA_DIR may be passed from the environment; when absent
// a fresh mkdtemp directory under os.tmpdir() is created. PORT and NODE_ENV
// accept externally-supplied values with safe test defaults. Never writes to
// backend/data or any user-permanent directory.
const path = require('path');
const fs = require('fs');
const os = require('os');

process.env.PORT = process.env.PORT || '3099';
process.env.NODE_ENV = process.env.NODE_ENV || 'test';

let dataDir = process.env.DIGITRONICS_DATA_DIR;
if (!dataDir) {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnistore-e2e-fixtures-'));
  process.env.DIGITRONICS_DATA_DIR = dataDir;
}
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

// Copy companies.json to test data dir (2 active companies for tenant isolation)
const companies = [
  { id: 'digitronics', code: 'DIGI', name: 'DigiTronics Test', active: true },
  { id: 'nile', code: 'NILE', name: 'Nile Electronics Test', active: true }
];
fs.writeFileSync(path.join(dataDir, 'companies.json'), JSON.stringify(companies, null, 2));

const usersService = require(path.resolve(__dirname, '../../backend/services/users.service'));
const centerService = require(path.resolve(__dirname, '../../backend/services/center.service'));
const teacherService = require(path.resolve(__dirname, '../../backend/services/teacher.service'));
const studentService = require(path.resolve(__dirname, '../../backend/services/student.service'));

const TENANT_A = 'digitronics';
const TENANT_B = 'nile';

function ctx(tid) { return { tenantId: tid }; }

function createUser(username, password, fullName, role, tenantIds = []) {
  const payload = { username, password, fullName, role };
  if (tenantIds.length > 0) payload.tenantIds = tenantIds;
  const result = usersService.create(payload);
  if (result.error) throw new Error(`createUser(${username}) failed: ${result.error}`);
  return usersService.sanitizeUser(result.user);
}

console.log('=== Creating users for Tenant A (digitronics) ===');
const ownerA = createUser('owner_a', 'Pass1234!', 'Owner A', 'Owner', [TENANT_A]);
const adminA = createUser('admin_a', 'Pass1234!', 'Admin A', 'Admin', [TENANT_A]);
const teacherUserA = createUser('teacher_a', 'Pass1234!', 'Teacher A User', 'Viewer', [TENANT_A]);
const studentUserA = createUser('student_a', 'Pass1234!', 'Student A User', 'Viewer', [TENANT_A]);
const noEduUserA = createUser('noedu_a', 'Pass1234!', 'No Edu A', 'Cashier', [TENANT_A]);

console.log('=== Creating users for Tenant B (nile) ===');
const ownerB = createUser('owner_b', 'Pass1234!', 'Owner B', 'Owner', [TENANT_B]);
const teacherUserB = createUser('teacher_b', 'Pass1234!', 'Teacher B User', 'Viewer', [TENANT_B]);
const studentUserB = createUser('student_b', 'Pass1234!', 'Student B User', 'Viewer', [TENANT_B]);

console.log('=== Creating centers ===');
const centerA = centerService.createCenter(ctx(TENANT_A), {
  centerCode: 'CTR-A1',
  name: 'Al-Azhar Center',
  description: 'Test education center A',
  status: 'active'
});
const centerB = centerService.createCenter(ctx(TENANT_B), {
  centerCode: 'CTR-B1',
  name: 'Cairo Center',
  description: 'Test education center B',
  status: 'active'
});
console.log('Center A:', centerA.id, centerA.centerCode);
console.log('Center B:', centerB.id, centerB.centerCode);

console.log('=== Linking users to centers ===');
centerService.linkUser(ctx(TENANT_A), centerA.id, ownerA.id);
centerService.linkUser(ctx(TENANT_B), centerB.id, ownerB.id);

// Dedicated center for membership-revocation E2E test: a Cashier linked to it.
const centerA2 = centerService.createCenter(ctx(TENANT_A), {
  centerCode: 'CTR-A2',
  name: 'Revocation Test Center',
  description: 'Center used for membership revocation E2E test',
  status: 'active'
});
const cashierA = createUser('cashierA', 'Pass1234!', 'Cashier A', 'Cashier', [TENANT_A]);
centerService.linkUser(ctx(TENANT_A), centerA2.id, cashierA.id);
console.log('Center A2:', centerA2.id, centerA2.centerCode);
console.log('Cashier A:', cashierA.username, '-> linked to', centerA2.id);

console.log('=== Creating teachers ===');
const teacherA = teacherService.createTeacher(ctx(TENANT_A), {
  teacherCode: 'TCH-A1',
  firstName: 'Ahmed',
  lastName: 'Teacher',
  email: 'ahmed@test.com',
  status: 'active'
});
const teacherB = teacherService.createTeacher(ctx(TENANT_B), {
  teacherCode: 'TCH-B1',
  firstName: 'Fatima',
  lastName: 'Teacher',
  email: 'fatima@test.com',
  status: 'active'
});
console.log('Teacher A:', teacherA.id, teacherA.teacherCode);
console.log('Teacher B:', teacherB.id, teacherB.teacherCode);

console.log('=== Linking users to teachers ===');
teacherService.linkUser(ctx(TENANT_A), teacherA.id, teacherUserA.id);
teacherService.linkUser(ctx(TENANT_B), teacherB.id, teacherUserB.id);

console.log('=== Creating students ===');
const studentA = studentService.createStudent(ctx(TENANT_A), {
  studentCode: 'STU-A1',
  firstName: 'Omar',
  lastName: 'Student',
  email: 'omar@test.com',
  status: 'active'
});
const studentB = studentService.createStudent(ctx(TENANT_B), {
  studentCode: 'STU-B1',
  firstName: 'Sara',
  lastName: 'Student',
  email: 'sara@test.com',
  status: 'active'
});
console.log('Student A:', studentA.id, studentA.studentCode);
console.log('Student B:', studentB.id, studentB.studentCode);

console.log('=== Linking users to students ===');
studentService.linkUser(ctx(TENANT_A), studentA.id, studentUserA.id);
studentService.linkUser(ctx(TENANT_B), studentB.id, studentUserB.id);

console.log('=== Fixture setup complete ===');
console.log('Tenant A:', TENANT_A, '| Tenant B:', TENANT_B);
console.log('Owner A:', ownerA.username, '| Admin A:', adminA.username);
console.log('Teacher A:', teacherUserA.username, '| Student A:', studentUserA.username);
console.log('Owner B:', ownerB.username, '| Teacher B:', teacherUserB.username);
console.log('Student B:', studentUserB.username);
console.log('No edu user A:', noEduUserA.username);
console.log('Center A:', centerA.id, '| Center B:', centerB.id);
console.log('Teacher A:', teacherA.id, '| Teacher B:', teacherB.id);
console.log('Student A:', studentA.id, '| Student B:', studentB.id);
