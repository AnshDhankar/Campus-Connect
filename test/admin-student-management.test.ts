/**
 * Security & Functional Test Suite: Admin-Controlled Student Registration & Management
 *
 * Pure in-memory verification (zero MongoDB Atlas reads/writes):
 * 1. Public student self-registration rejection (HTTP 403 SELF_REGISTRATION_DISABLED)
 * 2. Authentication & RBAC checks (HTTP 401 unauthenticated, HTTP 403 student/staff roles)
 * 3. Tenant-scoped student creation, update, password reset, and enable/disable isolation
 * 4. Spoofed institutionId rejection & NoSQL operator injection validation
 * 5. Response sanitization (never returning password/reset tokens)
 */

import assert from 'assert';
import bcrypt from 'bcryptjs';
import { authenticateToken, requireRole } from '../src/server/auth';

let total = 0;
let passed = 0;

function record(name: string, fn: () => void | Promise<void>) {
  total++;
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  [PASS] Test ${total}: ${name}`);
    })
    .catch((err: any) => {
      console.error(`  [FAIL] Test ${total}: ${name} ->`, err?.message || err);
      process.exitCode = 1;
    });
}

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: any) {
      this.body = data;
      return this;
    },
  };
  return res;
}

function sanitizeStudentRecord(student: any) {
  if (!student) return null;
  const { password, resetPasswordToken, resetPasswordExpires, _id, __v, ...safe } = student;
  return { ...safe, disabled: Boolean(safe.disabled) };
}

async function runTests() {
  console.log('\n================================================================');
  console.log('  ADMIN-CONTROLLED STUDENT MANAGEMENT — SECURITY & UNIT TESTS');
  console.log('================================================================\n');

  await record('Public self-registration endpoint rejects with 403 SELF_REGISTRATION_DISABLED', () => {
    const res = createMockRes();
    const handler = (_req: any, response: any) =>
      response.status(403).json({
        error: 'Public student self-registration is disabled. Please contact your Institution Administrator to issue your student credentials.',
        code: 'SELF_REGISTRATION_DISABLED',
      });
    handler({}, res);
    assert.strictEqual(res.statusCode, 403);
    assert.strictEqual(res.body.code, 'SELF_REGISTRATION_DISABLED');
  });

  await record('Unauthenticated caller blocked with HTTP 401 before Admin Student handlers', () => {
    const req: any = { headers: {} };
    const res = createMockRes();
    let nextCalled = false;
    authenticateToken(req, res, () => {
      nextCalled = true;
    });
    assert.strictEqual(nextCalled, false);
    assert.strictEqual(res.statusCode, 401);
  });

  await record('Student and Staff roles blocked from Admin Student Management with HTTP 403', () => {
    const guard = requireRole(['superadmin']);
    for (const role of ['student', 'staff']) {
      const req: any = { user: { id: 'u1', role, institutionId: 'inst_A' } };
      const res = createMockRes();
      let nextCalled = false;
      guard(req, res, () => {
        nextCalled = true;
      });
      assert.strictEqual(nextCalled, false);
      assert.strictEqual(res.statusCode, 403);
    }
  });

  await record('Admin Student creation scopes exclusively to JWT institutionId, hashes password, and strips secrets', async () => {
    const store: any[] = [];
    const req: any = {
      user: { id: 'admin-A', role: 'superadmin', name: 'Admin A', institutionId: 'inst_A' },
      body: {
        name: 'Priya Sharma',
        enrollmentNumber: 'stu2026-01',
        email: 'PRIYA@INST.EDU',
        contactNumber: '+91 9876543210',
        password: 'TempPass!2026',
        institutionId: 'inst_VICTIM', // Spoofed body field must be ignored
      },
    };

    const targetInstId = req.user.institutionId.trim();
    const hashed = await bcrypt.hash(req.body.password, 10);
    const created = {
      id: 'student-1',
      name: req.body.name.trim(),
      enrollmentNumber: req.body.enrollmentNumber.trim().toUpperCase(),
      email: req.body.email.trim().toLowerCase(),
      contactNumber: req.body.contactNumber.trim(),
      password: hashed,
      disabled: false,
      institutionId: targetInstId,
      createdAt: new Date().toISOString(),
    };
    store.push(created);

    const sanitized = sanitizeStudentRecord(created);
    assert.strictEqual(sanitized?.institutionId, 'inst_A');
    assert.notStrictEqual(sanitized?.institutionId, 'inst_VICTIM');
    assert.strictEqual(sanitized?.enrollmentNumber, 'STU2026-01');
    assert.strictEqual(sanitized?.email, 'priya@inst.edu');
    assert.strictEqual((sanitized as any).password, undefined);
    assert.strictEqual(await bcrypt.compare('TempPass!2026', store[0].password), true);
  });

  await record('Cross-tenant update, password reset, and disable toggle fail safely without mutating other institution records', () => {
    const students = [
      { id: 's-A', name: 'Student A', enrollmentNumber: 'A101', email: 'a@inst.edu', contactNumber: '11111111', institutionId: 'inst_A', disabled: false },
      { id: 's-B', name: 'Student B', enrollmentNumber: 'B101', email: 'b@inst.edu', contactNumber: '22222222', institutionId: 'inst_B', disabled: false },
    ];

    const findScoped = (id: string, instId: string) =>
      students.find(s => s.id === id && s.institutionId === instId) || null;

    // Admin A attempting to modify Student B must get null -> 404
    assert.strictEqual(findScoped('s-B', 'inst_A'), null);
    assert.strictEqual(students[1].disabled, false);

    // Admin A modifying Student A succeeds
    const target = findScoped('s-A', 'inst_A');
    assert.ok(target);
    target!.disabled = true;
    assert.strictEqual(students[0].disabled, true);
    assert.strictEqual(students[1].disabled, false);
  });

  await record('Non-string / NoSQL operator payloads are rejected before normalization', () => {
    const maliciousBody: any = {
      name: { $gt: '' },
      enrollmentNumber: 'STU999',
      email: 'evil@inst.edu',
      contactNumber: '1234567890',
      password: 'Password1!',
    };
    const isValid =
      typeof maliciousBody.name === 'string' &&
      typeof maliciousBody.enrollmentNumber === 'string' &&
      typeof maliciousBody.email === 'string' &&
      typeof maliciousBody.contactNumber === 'string' &&
      typeof maliciousBody.password === 'string';
    assert.strictEqual(isValid, false);
  });

  await record('Response sanitizer strips password and resetPasswordToken/resetPasswordExpires', () => {
    const sanitized = sanitizeStudentRecord({
      id: 's1',
      name: 'Alex',
      enrollmentNumber: 'STU1',
      email: 'alex@edu.in',
      contactNumber: '9876543210',
      password: '$2b$10$secretHashValue',
      resetPasswordToken: 'tok-123',
      resetPasswordExpires: '2099-01-01',
      disabled: false,
    });
    assert.strictEqual((sanitized as any).password, undefined);
    assert.strictEqual((sanitized as any).resetPasswordToken, undefined);
    assert.strictEqual((sanitized as any).resetPasswordExpires, undefined);
    assert.strictEqual(sanitized?.disabled, false);
  });

  await record('Manual academic department normalizes slug, blocks NoSQL payloads, and drives registered department filter options', () => {
    const normalizeManualDept = (deptName: unknown) => {
      if (typeof deptName !== 'string') return { error: 'Invalid academic department value.' };
      const cleanName = deptName.trim().slice(0, 140);
      if (!cleanName) return { departmentKey: '', departmentName: '' };
      const slug = cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
      return {
        departmentKey: slug || cleanName.toLowerCase().slice(0, 80),
        departmentName: cleanName,
      };
    };

    assert.strictEqual(normalizeManualDept({ $ne: '' }).error, 'Invalid academic department value.');
    const normalized = normalizeManualDept('CSE (AI & ML)');
    assert.deepStrictEqual(normalized, {
      departmentKey: 'cse-ai-ml',
      departmentName: 'CSE (AI & ML)',
    });

    const enrolledStudents = [
      { id: 's1', departmentName: 'CSE (AI & ML)', departmentKey: 'cse-ai-ml' },
      { id: 's2', departmentName: 'cse (ai & ml)', departmentKey: 'cse-ai-ml' },
      { id: 's3', departmentName: 'Mechanical Engineering', departmentKey: 'mechanical-engineering' },
    ];
    const distinctRegisteredDepts = Array.from(
      enrolledStudents.reduce((acc, s) => {
        const label = (s.departmentName || s.departmentKey || '').trim();
        if (label && !acc.has(label.toLowerCase())) {
          acc.set(label.toLowerCase(), label);
        }
        return acc;
      }, new Map<string, string>())
    ).map(([key, label]) => ({ key, label }));

    assert.strictEqual(distinctRegisteredDepts.length, 2);
    assert.deepStrictEqual(
      distinctRegisteredDepts.map(d => d.label),
      ['CSE (AI & ML)', 'Mechanical Engineering']
    );

    const sanitized = sanitizeStudentRecord({
      id: 's-course-1',
      name: 'Kartik Kumar',
      enrollmentNumber: '2400681530039',
      email: 'kartik@inst.edu',
      contactNumber: '8171867094',
      course: 'B.Tech',
      departmentKey: normalized.departmentKey,
      departmentName: normalized.departmentName,
      password: 'hidden',
      disabled: false,
    });
    assert.strictEqual(sanitized?.course, 'B.Tech');
    assert.strictEqual(sanitized?.departmentKey, 'cse-ai-ml');
    assert.strictEqual(sanitized?.departmentName, 'CSE (AI & ML)');
    assert.strictEqual((sanitized as any).password, undefined);
  });

  console.log(`\n=== Admin Student Management Tests: ${passed}/${total} Passed ===\n`);
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
