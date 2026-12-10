/**
 * End-to-End API Integration & Security Isolation Test Suite:
 * Sub-Department Credentials, Strict Queue/Ticket Isolation, & Main Dept Oversight
 *
 * Uses an isolated temp directory (local JSON mode) so live Atlas/workspace data is never touched.
 */

import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import bcrypt from 'bcryptjs';

const originalCwd = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-subdept-isolation-'));

// Configure isolated local test environment BEFORE importing server/db modules
process.env.NODE_ENV = 'test';
process.env.STORAGE_MODE = 'local';
process.env.SKIP_SERVER_LISTEN = 'true';
process.env.JWT_SECRET = 'subdept-isolation-verification-secret-key-2026!';
delete process.env.MONGODB_URI;
process.chdir(tmpDir);

let total = 0;
let passed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  total++;
  try {
    await fn();
    passed++;
    console.log(`  [PASS] Test ${total}: ${name}`);
  } catch (err: any) {
    console.error(`  [FAIL] Test ${total}: ${name} ->`, err?.message || err);
    if (err?.stack) console.error(err.stack);
    process.exitCode = 1;
  }
}

async function apiJson(
  baseUrl: string,
  route: string,
  options: { method?: string; token?: string; body?: any } = {}
) {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

async function runSuite() {
  let server: http.Server | null = null;

  try {
    const { db } = await import('../src/server/db');
    const { createApp } = await import('../server');

    const instId = 'inst-test-miet';
    await db.institutions.create({
      id: instId,
      name: 'MIET Test Institute',
      type: 'College',
      status: 'active',
      createdAt: new Date().toISOString(),
    });

    const deptPassHash = await bcrypt.hash('MainAcad@2026', 10);
    const hostelPassHash = await bcrypt.hash('MainHostel@2026', 10);
    const adminPassHash = await bcrypt.hash('AdminRoot@2026', 10);
    const studentPassHash = await bcrypt.hash('StudentPass@2026', 10);

    await db.departments.create({
      key: 'academic',
      name: 'Academic & Curriculum Desk',
      officialPhone: '+91 1210000001',
      officialEmail: 'academic@miet-test.edu',
      description: 'Main Academic office',
      head: 'Dr. Main Dean',
      username: 'acad_main',
      password: deptPassHash,
      status: 'active',
      institutionId: instId,
    });

    await db.departments.create({
      key: 'hostel',
      name: 'Hostel Administration',
      officialPhone: '+91 1210000002',
      officialEmail: 'hostel@miet-test.edu',
      description: 'Hostel operations',
      head: 'Chief Warden',
      username: 'hostel_main',
      password: hostelPassHash,
      status: 'active',
      institutionId: instId,
    });

    await db.staff.create({
      id: 'admin-miet-1',
      name: 'MIET Super Admin',
      email: 'admin@miet-test.edu',
      username: 'admin@miet-test.edu',
      password: adminPassHash,
      departmentKey: 'administration',
      role: 'superadmin',
      institutionId: instId,
      status: 'active',
    });

    await db.students.create({
      id: 'stu-cse-1',
      name: 'Aarav CSE Student',
      enrollmentNumber: 'MIET-CSE-001',
      email: 'aarav@miet-test.edu',
      contactNumber: '+91 9000000001',
      password: studentPassHash,
      institutionId: instId,
      departmentName: 'Computer Science Engineering',
      course: 'B.Tech',
      createdAt: new Date().toISOString(),
    });

    const app = await createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    console.log('\n================================================================');
    console.log('  SUB-DEPARTMENT ISOLATION & CREDENTIAL INTEGRATION TEST SUITE');
    console.log('================================================================\n');

    let mainAcadToken = '';
    let mainHostelToken = '';
    let studentToken = '';
    let subCseToken = '';
    let subEceToken = '';
    let subCseId = '';
    let subEceId = '';
    let hostelSubId = '';
    let ticketCseId = '';
    let ticketEceId = '';

    await test('Main Department Head and Student authenticate via standard login portals', async () => {
      const acadLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'department', institutionId: instId, username: 'acad_main', password: 'MainAcad@2026' },
      });
      assert.strictEqual(acadLogin.status, 200);
      assert.ok(acadLogin.data.token);
      assert.strictEqual(acadLogin.data.user.departmentKey, 'academic');
      assert.strictEqual(Boolean(acadLogin.data.user.subDepartmentId), false);
      mainAcadToken = acadLogin.data.token;

      const hostelLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'department', institutionId: instId, username: 'hostel_main', password: 'MainHostel@2026' },
      });
      assert.strictEqual(hostelLogin.status, 200);
      mainHostelToken = hostelLogin.data.token;

      const studLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'student', institutionId: instId, username: 'MIET-CSE-001', password: 'StudentPass@2026' },
      });
      assert.strictEqual(studLogin.status, 200);
      studentToken = studLogin.data.token;
    });

    await test('Main Academic Head creates CSE & ECE sub-departments with hashed credentials & sanitized API responses', async () => {
      const createCse = await apiJson(baseUrl, '/api/department/subdepartments', {
        method: 'POST',
        token: mainAcadToken,
        body: {
          name: 'Computer Science & Engineering',
          headName: 'Dr. Anjali Verma',
          officialEmail: 'hod.cse@miet-test.edu',
          contactNumber: '+91 9811111111',
          officeLocation: 'Block A, Floor 2',
          username: 'acad_cse',
          password: 'CseUnit@2026',
          status: 'active',
        },
      });
      assert.strictEqual(createCse.status, 201);
      assert.strictEqual(createCse.data.username, 'acad_cse');
      assert.strictEqual(createCse.data.hasCredentials, true);
      assert.strictEqual(createCse.data.password, undefined, 'Password hash must never be exposed in API response');
      subCseId = createCse.data.id;

      const storedCse = await db.subdepartments.findById(subCseId);
      assert.ok(storedCse?.password?.startsWith('$2'), 'Password must be bcrypt-hashed in DB');
      assert.strictEqual(await bcrypt.compare('CseUnit@2026', storedCse!.password!), true);

      const createEce = await apiJson(baseUrl, '/api/department/subdepartments', {
        method: 'POST',
        token: mainAcadToken,
        body: {
          name: 'Electronics & Communication',
          headName: 'Prof. Rohit Sharma',
          officialEmail: 'hod.ece@miet-test.edu',
          contactNumber: '+91 9822222222',
          officeLocation: 'Block B, Floor 1',
          username: 'acad_ece',
          password: 'EceUnit@2026',
          status: 'active',
        },
      });
      assert.strictEqual(createEce.status, 201);
      assert.strictEqual(createEce.data.password, undefined);
      subEceId = createEce.data.id;

      // Duplicate username across department/sub-department must be blocked (409)
      const dupUsername = await apiJson(baseUrl, '/api/department/subdepartments', {
        method: 'POST',
        token: mainAcadToken,
        body: {
          name: 'Mechanical Engineering',
          headName: 'Prof. Mechanical',
          officialEmail: 'hod.me@miet-test.edu',
          contactNumber: '+91 9833333333',
          username: 'acad_cse',
          password: 'MeUnit@2026',
        },
      });
      assert.strictEqual(dupUsername.status, 409);

      // Hostel Head creates a hostel sub-department for cross-department isolation checks
      const createHostelSub = await apiJson(baseUrl, '/api/department/subdepartments', {
        method: 'POST',
        token: mainHostelToken,
        body: {
          name: 'Boys Hostel Block 1',
          headName: 'Warden Verma',
          officialEmail: 'bh1@miet-test.edu',
          contactNumber: '+91 9844444444',
          username: 'hostel_bh1',
          password: 'HostelUnit@2026',
        },
      });
      assert.strictEqual(createHostelSub.status, 201);
      hostelSubId = createHostelSub.data.id;
    });

    await test('Sub-Department Heads log in through existing Department Portal and receive subDepartmentId-scoped tokens', async () => {
      const cseLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'department', institutionId: instId, username: 'acad_cse', password: 'CseUnit@2026' },
      });
      assert.strictEqual(cseLogin.status, 200);
      assert.strictEqual(cseLogin.data.user.role, 'staff');
      assert.strictEqual(cseLogin.data.user.departmentKey, 'academic');
      assert.strictEqual(cseLogin.data.user.subDepartmentId, subCseId);
      assert.strictEqual(cseLogin.data.user.subDepartmentName, 'Computer Science & Engineering');
      subCseToken = cseLogin.data.token;

      const eceLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'department', institutionId: instId, username: 'acad_ece', password: 'EceUnit@2026' },
      });
      assert.strictEqual(eceLogin.status, 200);
      assert.strictEqual(eceLogin.data.user.subDepartmentId, subEceId);
      subEceToken = eceLogin.data.token;

      // Sub-Department can also log in via its officialEmail through the Department Portal
      const eceEmailLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'department', institutionId: instId, username: 'hod.ece@miet-test.edu', password: 'EceUnit@2026' },
      });
      assert.strictEqual(eceEmailLogin.status, 200);
      assert.strictEqual(eceEmailLogin.data.user.subDepartmentId, subEceId);

      // Disabling sub-department blocks login cleanly with 403
      const disableRes = await apiJson(baseUrl, `/api/department/subdepartments/${subEceId}`, {
        method: 'PATCH',
        token: mainAcadToken,
        body: { status: 'inactive' },
      });
      assert.strictEqual(disableRes.status, 200);

      const blockedLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'department', institutionId: instId, username: 'acad_ece', password: 'EceUnit@2026' },
      });
      assert.strictEqual(blockedLogin.status, 403);

      // Re-enable ECE sub-department
      const reenableRes = await apiJson(baseUrl, `/api/department/subdepartments/${subEceId}`, {
        method: 'PATCH',
        token: mainAcadToken,
        body: { status: 'active' },
      });
      assert.strictEqual(reenableRes.status, 200);
    });

    await test('Ticket submission requires valid active subDepartmentId when department has sub-departments', async () => {
      // Missing subDepartmentId when academic has active units -> 400
      const missingSub = await apiJson(baseUrl, '/api/requests', {
        method: 'POST',
        token: studentToken,
        body: {
          departmentKey: 'academic',
          requestType: 'complaint',
          subject: 'Lab attendance issue',
          description: 'Attendance was not updated for Tuesday lab session.',
        },
      });
      assert.strictEqual(missingSub.status, 400);

      // Cross-department subDepartmentId (hostel unit sent to academic dept) -> 400
      const wrongDeptSub = await apiJson(baseUrl, '/api/requests', {
        method: 'POST',
        token: studentToken,
        body: {
          departmentKey: 'academic',
          subDepartmentId: hostelSubId,
          requestType: 'complaint',
          subject: 'Mismatch test',
          description: 'Attempting to attach hostel unit under academic dept.',
        },
      });
      assert.strictEqual(wrongDeptSub.status, 400);

      // Valid CSE complaint
      const createCseTicket = await apiJson(baseUrl, '/api/requests', {
        method: 'POST',
        token: studentToken,
        body: {
          departmentKey: 'academic',
          subDepartmentId: subCseId,
          requestType: 'complaint',
          subject: 'CSE Compiler Lab projector broken',
          description: 'Projector in CSE Lab 2 does not turn on during morning classes.',
        },
      });
      assert.strictEqual(createCseTicket.status, 201);
      assert.strictEqual(createCseTicket.data.subDepartmentId, subCseId);
      ticketCseId = createCseTicket.data.id;

      // Valid ECE help request
      const createEceTicket = await apiJson(baseUrl, '/api/requests', {
        method: 'POST',
        token: studentToken,
        body: {
          departmentKey: 'academic',
          subDepartmentId: subEceId,
          requestType: 'help',
          subject: 'ECE Oscilloscope calibration kit request',
          description: 'Requesting approval for VLSI lab oscilloscope bench kit.',
        },
      });
      assert.strictEqual(createEceTicket.status, 201);
      assert.strictEqual(createEceTicket.data.subDepartmentId, subEceId);
      ticketEceId = createEceTicket.data.id;
    });

    await test('Strict isolation: Sub-department users can ONLY view/mutate their own unit tickets and notifications', async () => {
      // List isolation
      const cseList = await apiJson(baseUrl, '/api/requests', { token: subCseToken });
      assert.strictEqual(cseList.status, 200);
      assert.strictEqual(cseList.data.length, 1);
      assert.strictEqual(cseList.data[0].id, ticketCseId);

      const eceList = await apiJson(baseUrl, '/api/requests', { token: subEceToken });
      assert.strictEqual(eceList.status, 200);
      assert.strictEqual(eceList.data.length, 1);
      assert.strictEqual(eceList.data[0].id, ticketEceId);

      // Cross-sub-department GET by ID -> 403
      const cseReadEce = await apiJson(baseUrl, `/api/requests/${ticketEceId}`, { token: subCseToken });
      assert.strictEqual(cseReadEce.status, 403);

      // Cross-sub-department mutations -> 403
      const csePatchStatus = await apiJson(baseUrl, `/api/requests/${ticketEceId}/status`, {
        method: 'PATCH',
        token: subCseToken,
        body: { status: 'resolved', remarks: 'Unauthorized cross-unit close' },
      });
      assert.strictEqual(csePatchStatus.status, 403);

      const csePatchPriority = await apiJson(baseUrl, `/api/requests/${ticketEceId}/priority`, {
        method: 'PATCH',
        token: subCseToken,
        body: { priority: 'urgent' },
      });
      assert.strictEqual(csePatchPriority.status, 403);

      const csePatchNotes = await apiJson(baseUrl, `/api/requests/${ticketEceId}/internal-notes`, {
        method: 'PATCH',
        token: subCseToken,
        body: { internalNotes: 'Snooped note' },
      });
      assert.strictEqual(csePatchNotes.status, 403);

      // Notification isolation
      const cseNotifs = await apiJson(baseUrl, '/api/notifications', { token: subCseToken });
      assert.strictEqual(cseNotifs.status, 200);
      assert.ok(cseNotifs.data.some((n: any) => String(n.message).includes('CSE Compiler Lab')));
      assert.strictEqual(
        cseNotifs.data.some((n: any) => String(n.message).includes('ECE Oscilloscope')),
        false,
        'CSE must never receive ECE ticket notifications'
      );

      // Sub-department /api/subdepartments visibility -> strictly own unit only
      const cseOwnUnits = await apiJson(baseUrl, '/api/subdepartments', { token: subCseToken });
      assert.strictEqual(cseOwnUnits.status, 200);
      assert.strictEqual(cseOwnUnits.data.length, 1);
      assert.strictEqual(cseOwnUnits.data[0].id, subCseId);

      // Sub-department CANNOT manage or create sibling units (403)
      const subCreateAttempt = await apiJson(baseUrl, '/api/department/subdepartments', {
        method: 'POST',
        token: subCseToken,
        body: {
          name: 'Unauthorized Unit',
          headName: 'Nobody',
          officialEmail: 'no@miet-test.edu',
          contactNumber: '9999999999',
          username: 'unauth_unit',
          password: 'Password123',
        },
      });
      assert.strictEqual(subCreateAttempt.status, 403);

      // Sub-department CANNOT re-route its ticket into another unit (403)
      const subRerouteAttempt = await apiJson(baseUrl, `/api/requests/${ticketCseId}/subdepartment`, {
        method: 'PATCH',
        token: subCseToken,
        body: { subDepartmentId: subEceId },
      });
      assert.strictEqual(subRerouteAttempt.status, 403);
    });

    await test('Main Academic Head sees all sub-dept tickets, can re-route tickets, and cannot touch Hostel units', async () => {
      const mainList = await apiJson(baseUrl, '/api/requests', { token: mainAcadToken });
      assert.strictEqual(mainList.status, 200);
      assert.strictEqual(mainList.data.length, 2);

      const mainUnits = await apiJson(baseUrl, '/api/subdepartments', { token: mainAcadToken });
      assert.strictEqual(mainUnits.status, 200);
      assert.strictEqual(mainUnits.data.length, 2);
      assert.ok(mainUnits.data.every((u: any) => u.password === undefined && u.hasCredentials === true));

      // Cross-department admin attempt by Academic Head against Hostel unit -> 403
      const crossDeptEdit = await apiJson(baseUrl, `/api/department/subdepartments/${hostelSubId}`, {
        method: 'PATCH',
        token: mainAcadToken,
        body: { headName: 'Tampered Warden' },
      });
      assert.strictEqual(crossDeptEdit.status, 403);

      // Re-route CSE ticket -> ECE sub-department
      const rerouteRes = await apiJson(baseUrl, `/api/requests/${ticketCseId}/subdepartment`, {
        method: 'PATCH',
        token: mainAcadToken,
        body: { subDepartmentId: subEceId },
      });
      assert.strictEqual(rerouteRes.status, 200);
      assert.strictEqual(rerouteRes.data.subDepartmentId, subEceId);

      // Verify CSE now sees 0 tickets and ECE sees 2 tickets
      const cseAfterReroute = await apiJson(baseUrl, '/api/requests', { token: subCseToken });
      const eceAfterReroute = await apiJson(baseUrl, '/api/requests', { token: subEceToken });
      assert.strictEqual(cseAfterReroute.data.length, 0);
      assert.strictEqual(eceAfterReroute.data.length, 2);

      // Cannot delete ECE while open tickets exist -> 400; CSE has 0 tickets -> can delete
      const blockedDelete = await apiJson(baseUrl, `/api/department/subdepartments/${subEceId}`, {
        method: 'DELETE',
        token: mainAcadToken,
      });
      assert.strictEqual(blockedDelete.status, 400);

      const safeDelete = await apiJson(baseUrl, `/api/department/subdepartments/${subCseId}`, {
        method: 'DELETE',
        token: mainAcadToken,
      });
      assert.strictEqual(safeDelete.status, 200);

      // Main Department Head can directly accept & resolve (solve) any sub-department's ticket
      const mainSolveSubTicket = await apiJson(baseUrl, `/api/requests/${ticketEceId}/status`, {
        method: 'PATCH',
        token: mainAcadToken,
        body: { status: 'resolved', remarks: 'Solved directly by Main Academic Head oversight.' },
      });
      assert.strictEqual(mainSolveSubTicket.status, 200);
      assert.strictEqual(mainSolveSubTicket.data.status, 'resolved');
      assert.strictEqual(mainSolveSubTicket.data.subDepartmentId, subEceId);
    });

    await test('Password reset by Main Department Head and self-service change-password preserve subDepartment scope', async () => {
      const resetRes = await apiJson(baseUrl, `/api/department/subdepartments/${subEceId}/reset-password`, {
        method: 'POST',
        token: mainAcadToken,
        body: { password: 'EceReset@2026' },
      });
      assert.strictEqual(resetRes.status, 200);

      // Old password must fail
      const oldLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'department', institutionId: instId, username: 'acad_ece', password: 'EceUnit@2026' },
      });
      assert.strictEqual(oldLogin.status, 401);

      // Reset password succeeds
      const newLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'department', institutionId: instId, username: 'acad_ece', password: 'EceReset@2026' },
      });
      assert.strictEqual(newLogin.status, 200);
      const freshEceToken = newLogin.data.token;

      // Sub-department head updates own password via /api/auth/change-password
      const selfChange = await apiJson(baseUrl, '/api/auth/change-password', {
        method: 'POST',
        token: freshEceToken,
        body: {
          currentPassword: 'EceReset@2026',
          newPassword: 'EceSelfNew@2026',
          confirmPassword: 'EceSelfNew@2026',
        },
      });
      assert.strictEqual(selfChange.status, 200);
      assert.strictEqual(selfChange.data.user.subDepartmentId, subEceId);
      assert.ok(selfChange.data.token);

      const finalLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'department', institutionId: instId, username: 'acad_ece', password: 'EceSelfNew@2026' },
      });
      assert.strictEqual(finalLogin.status, 200);
      assert.strictEqual(finalLogin.data.user.subDepartmentId, subEceId);

      // Legacy unit created before credentials existed can receive username + password via reset-password
      const legacyUnit = await db.subdepartments.create({
        name: 'CSE AI & ML',
        headName: 'Dr. Akhlesh Pandey',
        officialEmail: 'aiml@miet-test.edu',
        contactNumber: '+91 9389662873',
        officeLocation: 'M-Block, 604',
        status: 'active',
        departmentKey: 'academic',
        institutionId: instId,
      });
      const backfillRes = await apiJson(baseUrl, `/api/department/subdepartments/${legacyUnit.id}/reset-password`, {
        method: 'POST',
        token: mainAcadToken,
        body: { username: 'academic_cse_aiml', password: 'AimlUnit@2026' },
      });
      assert.strictEqual(backfillRes.status, 200);
      assert.strictEqual(backfillRes.data.subDepartment.username, 'academic_cse_aiml');
      assert.strictEqual(backfillRes.data.subDepartment.hasCredentials, true);

      const legacyLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'department', institutionId: instId, username: 'academic_cse_aiml', password: 'AimlUnit@2026' },
      });
      assert.strictEqual(legacyLogin.status, 200);
      assert.strictEqual(legacyLogin.data.user.subDepartmentId, legacyUnit.id);
    });

    await test('Deleting an institution removes all associated records including sub-departments cleanly', async () => {
      await db.institutions.create({
        id: 'inst-other-keep',
        name: 'Keep Institute',
        type: 'College',
        status: 'active',
        createdAt: new Date().toISOString(),
      });
      await db.subdepartments.create({
        name: 'Keep Unit',
        headName: 'Keep Head',
        officialEmail: 'keep@keep.edu',
        contactNumber: '+91 9000000099',
        departmentKey: 'academic',
        institutionId: 'inst-other-keep',
        status: 'active',
      });

      const adminLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'superadmin', institutionId: instId, username: 'admin@miet-test.edu', password: 'AdminRoot@2026' },
      });
      assert.strictEqual(adminLogin.status, 200);

      const deleteInstRes = await apiJson(baseUrl, `/api/institutions/${instId}`, {
        method: 'DELETE',
        token: adminLogin.data.token,
      });
      assert.strictEqual(deleteInstRes.status, 200);

      assert.strictEqual(await db.institutions.findById(instId), null);
      assert.strictEqual((await db.subdepartments.findMany({ institutionId: instId })).length, 0);
      assert.strictEqual((await db.requests.findMany({ institutionId: instId })).length, 0);
      assert.strictEqual((await db.students.findMany({ institutionId: instId })).length, 0);
      assert.ok(await db.institutions.findById('inst-other-keep'));
      assert.strictEqual((await db.subdepartments.findMany({ institutionId: 'inst-other-keep' })).length, 1);
    });

    console.log(`\nSummary: ${passed}/${total} tests passed.`);
    if (passed !== total) {
      process.exitCode = 1;
    }
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    try {
      process.chdir(originalCwd);
    } catch {}
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

runSuite().catch((err) => {
  console.error('[FATAL TEST ERROR]', err);
  process.exit(1);
});
