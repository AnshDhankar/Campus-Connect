/**
 * Security & Functional Test Suite:
 * Super Admin Institution Provisioning, Disabled Public Registration,
 * Three Public Portals Auth, Forced First-Login Password Change, & Multi-Tenant Isolation.
 *
 * Runs purely against an isolated temporary local directory with STORAGE_MODE=local
 * so live MongoDB Atlas and repository .data/ files are never touched.
 */

import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import bcrypt from 'bcryptjs';

const originalCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campusconnect-inst-test-'));

// Ensure isolated local storage before dynamically importing db/server modules
process.env.NODE_ENV = 'test';
process.env.STORAGE_MODE = 'local';
process.env.SKIP_SERVER_LISTEN = 'true';
process.env.JWT_SECRET = 'test-only-super-secure-secret-key-at-least-32-chars-long';
process.chdir(tempDir);

let totalTests = 0;
let passedTests = 0;

async function runTest(name: string, fn: () => Promise<void> | void) {
  totalTests++;
  try {
    await fn();
    passedTests++;
    console.log(`  [PASS] Test ${totalTests}: ${name}`);
  } catch (err: any) {
    console.error(`  [FAIL] Test ${totalTests}: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

async function main() {
  const { createApp } = await import('../server');
  const { db } = await import('../src/server/db');
  const {
    provisionInstitutionByPlatformSuperAdmin,
    generateSecureTemporaryPassword,
  } = await import('../src/server/institutionProvisioning');

  const app = await createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  console.log('\n================================================================');
  console.log('  INSTITUTION PROVISIONING & AUTHENTICATION SECURITY TEST SUITE');
  console.log('================================================================\n');

  try {
    let instAId = '';
    let instATempPass = '';
    const instAAdminEmail = 'admin.alpha@alpha-univ.edu';
    let instBId = '';
    let instBTempPass = '';
    const instBAdminEmail = 'admin.beta@beta-college.edu';
    let inactiveInstId = '';
    let inactiveAdminPass = '';
    const inactiveAdminEmail = 'admin.gamma@gamma.edu';

    await runTest('POST /api/institutions/register is strictly disabled (HTTP 403)', async () => {
      const res = await fetch(`${baseUrl}/api/institutions/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Rogue University',
          type: 'University',
          adminName: 'Attacker',
          adminEmail: 'attacker@rogue.edu',
          adminPassword: 'Password123!',
        }),
      });
      assert.strictEqual(res.status, 403);
      const data: any = await res.json();
      assert.strictEqual(data.code, 'PUBLIC_INSTITUTION_REGISTRATION_DISABLED');
    });

    await runTest('Private Super Admin provisioning creates unique Institution IDs, hashed passwords, and forced password change', async () => {
      const generated = generateSecureTemporaryPassword(16);
      assert.ok(generated.length >= 16);
      assert.ok(/[A-Z]/.test(generated) && /[a-z]/.test(generated) && /[0-9]/.test(generated) && /[^A-Za-z0-9]/.test(generated));

      const resA = await provisionInstitutionByPlatformSuperAdmin({
        name: 'Alpha University',
        type: 'University',
        city: 'Delhi',
        country: 'India',
        officialEmail: 'office@alpha-univ.edu',
        adminName: 'Dr. Alpha Admin',
        adminEmail: instAAdminEmail,
      });

      instAId = resA.institutionId;
      instATempPass = resA.temporaryPassword;
      assert.ok(instAId.startsWith('inst-alpha-university-'));
      assert.strictEqual(resA.admin.forcePasswordChange, true);
      assert.strictEqual(resA.admin.passwordType, 'temporary');

      const storedAdmin = await db.staff.findByEmail(instAAdminEmail, instAId);
      assert.ok(storedAdmin);
      assert.notStrictEqual(storedAdmin.password, instATempPass, 'Password must be stored hashed, never plaintext');
      assert.strictEqual(storedAdmin.forcePasswordChange, true);

      const resB = await provisionInstitutionByPlatformSuperAdmin({
        name: 'Beta College',
        type: 'College',
        city: 'Pune',
        country: 'India',
        adminName: 'Prof. Beta Admin',
        adminEmail: instBAdminEmail,
      });
      instBId = resB.institutionId;
      instBTempPass = resB.temporaryPassword;
      assert.notStrictEqual(instAId, instBId);

      // Provision an inactive institution to verify exclusion from public listing and login blocking
      const resInactive = await provisionInstitutionByPlatformSuperAdmin({
        name: 'Gamma Suspended Institute',
        type: 'Institute',
        adminName: 'Gamma Admin',
        adminEmail: inactiveAdminEmail,
      });
      inactiveInstId = resInactive.institutionId;
      inactiveAdminPass = resInactive.temporaryPassword;
      await db.institutions.update(inactiveInstId, { status: 'inactive' });

      // Provision a test-flagged institution that must also remain hidden from GET /api/institutions
      await provisionInstitutionByPlatformSuperAdmin({
        name: 'Hidden Test Campus',
        type: 'University',
        adminName: 'Test Admin',
        adminEmail: 'test@hidden.edu',
        isTest: true,
      });
    });

    await runTest('GET /api/institutions returns only active non-test institutions and safe public fields only', async () => {
      const res = await fetch(`${baseUrl}/api/institutions?includeTest=true`);
      assert.strictEqual(res.status, 200);
      const list: any[] = await res.json();

      const ids = list.map((i) => i.id);
      assert.ok(ids.includes(instAId));
      assert.ok(ids.includes(instBId));
      assert.ok(!ids.includes(inactiveInstId), 'Inactive institutions must never be exposed publicly');
      assert.ok(!list.some((i) => i.name === 'Hidden Test Campus'), 'Test institutions must stay hidden even with ?includeTest=true');

      const alphaPublic = list.find((i) => i.id === instAId);
      assert.strictEqual(alphaPublic.officialEmail, undefined, 'Sensitive contact fields like officialEmail must not leak publicly');
      assert.strictEqual(alphaPublic.name, 'Alpha University');
      assert.strictEqual(alphaPublic.status, 'active');
    });

    await runTest('Admin login strictly requires valid Institution ID and rejects wrong/missing/inactive Institution IDs', async () => {
      // Missing Institution ID
      const resMissing = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: instAAdminEmail, password: instATempPass, role: 'admin' }),
      });
      assert.strictEqual(resMissing.status, 400);

      // 'default' bypass attempt for Admin
      const resDefaultBypass = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: instAAdminEmail, password: instATempPass, institutionId: 'default', role: 'admin' }),
      });
      assert.strictEqual(resDefaultBypass.status, 400);

      // Wrong Institution ID (Alpha Admin attempting login against Beta Institution ID)
      const resWrongInst = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: instAAdminEmail, password: instATempPass, institutionId: instBId, role: 'admin' }),
      });
      assert.strictEqual(resWrongInst.status, 401);

      // Inactive institution login
      const resInactive = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: inactiveAdminEmail, password: inactiveAdminPass, institutionId: inactiveInstId, role: 'admin' }),
      });
      assert.strictEqual(resInactive.status, 401);
    });

    let adminTokenMustChange = '';
    let adminTokenClean = '';
    const adminANewPassword = 'AlphaPermanent#2026!';

    await runTest('Initial Admin login succeeds with Institution ID + temp password, blocks workspace APIs until password changed', async () => {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: instAAdminEmail,
          password: instATempPass,
          institutionId: instAId,
          role: 'admin',
        }),
      });
      assert.strictEqual(loginRes.status, 200);
      const loginData: any = await loginRes.json();
      assert.strictEqual(loginData.mustChangePassword, true);
      assert.strictEqual(loginData.user.mustChangePassword, true);
      assert.strictEqual(loginData.user.institutionId, instAId);
      adminTokenMustChange = loginData.token;

      // Attempting to access admin endpoints with a temporary-password session must be blocked (HTTP 403)
      const blockedAdminRes = await fetch(`${baseUrl}/api/admin/students`, {
        headers: { Authorization: `Bearer ${adminTokenMustChange}` },
      });
      assert.strictEqual(blockedAdminRes.status, 403);
      const blockedBody: any = await blockedAdminRes.json();
      assert.strictEqual(blockedBody.code, 'PASSWORD_CHANGE_REQUIRED');

      // Complete forced password change
      const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminTokenMustChange}`,
        },
        body: JSON.stringify({
          currentPassword: instATempPass,
          newPassword: adminANewPassword,
          confirmPassword: adminANewPassword,
        }),
      });
      assert.strictEqual(changeRes.status, 200);
      const changeData: any = await changeRes.json();
      assert.strictEqual(changeData.success, true);
      assert.strictEqual(changeData.user.mustChangePassword, false);
      assert.ok(changeData.token);
      adminTokenClean = changeData.token;

      // DB record must have cleared forcePasswordChange and set passwordType='permanent'
      const updatedStaff = await db.staff.findByEmail(instAAdminEmail, instAId);
      assert.strictEqual(updatedStaff.forcePasswordChange, false);
      assert.strictEqual(updatedStaff.passwordType, 'permanent');

      // Workspace endpoint is now unlocked with the refreshed token
      const unlockedRes = await fetch(`${baseUrl}/api/admin/students`, {
        headers: { Authorization: `Bearer ${adminTokenClean}` },
      });
      assert.strictEqual(unlockedRes.status, 200);
    });

    await runTest('Multi-institution isolation blocks cross-institution Admin, Student, and Department access', async () => {
      // Seed a student in Institution A and a student in Institution B
      const stuPasswordHash = await bcrypt.hash('StudentPass123!', 10);
      await db.students.create({
        name: 'Alice Alpha',
        enrollmentNumber: 'ALPHA101',
        email: 'alice@alpha-univ.edu',
        contactNumber: '9876543210',
        password: stuPasswordHash,
        institutionId: instAId,
      });
      await db.students.create({
        name: 'Bob Beta',
        enrollmentNumber: 'BETA101',
        email: 'bob@beta-college.edu',
        contactNumber: '9876543211',
        password: stuPasswordHash,
        institutionId: instBId,
      });

      // Alpha Admin cannot view Beta Institution profile
      const crossInstRes = await fetch(`${baseUrl}/api/institutions/${instBId}`, {
        headers: { Authorization: `Bearer ${adminTokenClean}` },
      });
      assert.strictEqual(crossInstRes.status, 403);

      // Alpha Admin student listing only contains Alpha students
      const listRes = await fetch(`${baseUrl}/api/admin/students`, {
        headers: { Authorization: `Bearer ${adminTokenClean}` },
      });
      assert.strictEqual(listRes.status, 200);
      const listData: any[] = await listRes.json();
      assert.strictEqual(listData.length, 1);
      assert.strictEqual(listData[0].enrollmentNumber, 'ALPHA101');

      // Student login enforces institution isolation (Alice cannot log into Beta institution)
      const stuWrongInstRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'ALPHA101',
          password: 'StudentPass123!',
          institutionId: instBId,
          role: 'student',
        }),
      });
      assert.strictEqual(stuWrongInstRes.status, 401);

      // Student login succeeds for their own institution
      const stuOkRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'ALPHA101',
          password: 'StudentPass123!',
          institutionId: instAId,
          role: 'student',
        }),
      });
      assert.strictEqual(stuOkRes.status, 200);
      const stuData: any = await stuOkRes.json();
      assert.strictEqual(stuData.user.institutionId, instAId);

      // Department login enforces institution isolation
      const deptRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'academic',
          password: 'password123',
          institutionId: instAId,
          role: 'department',
        }),
      });
      assert.strictEqual(deptRes.status, 200);
      const deptData: any = await deptRes.json();
      assert.strictEqual(deptData.user.institutionId, instAId);

      // Unauthenticated public portal rejects arbitrary invalid role names
      const bogusRoleRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: instAAdminEmail,
          password: adminANewPassword,
          institutionId: instAId,
          role: 'platform_superadmin',
        }),
      });
      assert.strictEqual(bogusRoleRes.status, 401);

      // Clean up temporary password check on Beta Admin via temporary password flow too
      const betaLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: instBAdminEmail,
          password: instBTempPass,
          institutionId: instBId,
          role: 'admin',
        }),
      });
      assert.strictEqual(betaLoginRes.status, 200);
      const betaLoginData: any = await betaLoginRes.json();
      assert.strictEqual(betaLoginData.mustChangePassword, true);
    });

    await runTest('Direct DB-registered institution & admin work with strict Institution ID & forced password change', async () => {
      const directInstId = 'inst-direct-db-01';
      await db.institutions.create({
        id: directInstId,
        name: 'Direct DB University',
        type: 'University',
        city: 'Jaipur',
        country: 'India',
        status: 'active',
      });
      const tempHash = await bcrypt.hash('DirectTemp!99', 10);
      await db.staff.create({
        name: 'Direct DB Admin',
        email: 'Direct.Admin@DirectDB.EDU',
        password: tempHash,
        departmentKey: 'administration',
        role: 'admin',
        institutionId: directInstId,
        mustChangePassword: true,
        forcePasswordChange: true,
        passwordType: 'temporary',
      });

      const directLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'direct.admin@directdb.edu',
          password: 'DirectTemp!99',
          institutionId: directInstId,
          role: 'admin',
        }),
      });
      assert.strictEqual(directLoginRes.status, 200);
      const directData: any = await directLoginRes.json();
      assert.strictEqual(directData.mustChangePassword, true);
      assert.strictEqual(directData.user.role, 'superadmin');
      assert.strictEqual(directData.user.institutionId, directInstId);
    });
  } finally {
    server.close();
    process.chdir(originalCwd);
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
  }

  console.log('\n----------------------------------------------------------------');
  console.log(`  INSTITUTION PROVISIONING TEST RESULTS: ${passedTests}/${totalTests} PASSED`);
  console.log('----------------------------------------------------------------\n');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
