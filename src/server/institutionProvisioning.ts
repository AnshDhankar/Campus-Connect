import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { db, ensureDepartmentsExist } from './db';

export interface ProvisionInstitutionInput {
  name: string;
  type: string;
  category?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  website?: string;
  officialEmail?: string;
  contactNumber?: string;
  description?: string;
  logo?: string;
  adminName: string;
  adminEmail: string;
  adminUsername?: string;
  adminPhone?: string;
  adminDesignation?: string;
  /** Optional explicit temporary password override (used for automated unit verification). */
  temporaryPassword?: string;
  /** Optional explicit institution ID override (checked for uniqueness). */
  institutionId?: string;
  /** Allow provisioning a test-scoped record when running automated test suites. */
  isTest?: boolean;
}

export interface ProvisionInstitutionResult {
  institution: any;
  institutionId: string;
  admin: {
    id: string;
    name: string;
    email: string;
    username: string;
    role: 'superadmin';
    institutionId: string;
    forcePasswordChange: true;
    passwordType: 'temporary';
  };
  temporaryPassword: string;
}

const UPPERCASE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWERCASE_CHARS = 'abcdefghijkmnopqrstuvwxyz';
const DIGIT_CHARS = '23456789';
const SPECIAL_CHARS = '!@#$%^&*-_';
const ALL_CHARS = UPPERCASE_CHARS + LOWERCASE_CHARS + DIGIT_CHARS + SPECIAL_CHARS;

export function generateSecureTemporaryPassword(length = 16): string {
  const effectiveLength = Math.max(12, length);
  const chars: string[] = [
    UPPERCASE_CHARS[crypto.randomInt(UPPERCASE_CHARS.length)],
    LOWERCASE_CHARS[crypto.randomInt(LOWERCASE_CHARS.length)],
    DIGIT_CHARS[crypto.randomInt(DIGIT_CHARS.length)],
    SPECIAL_CHARS[crypto.randomInt(SPECIAL_CHARS.length)],
  ];
  while (chars.length < effectiveLength) {
    chars.push(ALL_CHARS[crypto.randomInt(ALL_CHARS.length)]);
  }
  // Fisher-Yates unbiased shuffle using crypto.randomInt
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function buildInstitutionSlug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18)
    .replace(/-+$/, '');
  return cleaned || 'campus';
}

export async function generateUniqueInstitutionId(name: string): Promise<string> {
  const slug = buildInstitutionSlug(name);
  for (let attempt = 0; attempt < 10; attempt++) {
    const suffix = crypto.randomBytes(4).toString('hex');
    const candidate = `inst-${slug}-${suffix}`;
    const existing = await db.institutions.findById(candidate);
    if (!existing) {
      return candidate;
    }
  }
  throw new Error('Failed to generate a unique Institution ID after multiple attempts.');
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Private Super Admin server-side service to provision a new institution and its initial Admin.
 * Never exposed to public HTTP routes or frontend registration UI.
 */
export async function provisionInstitutionByPlatformSuperAdmin(
  input: ProvisionInstitutionInput
): Promise<ProvisionInstitutionResult> {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const type = typeof input.type === 'string' ? input.type.trim() : '';
  const adminName = typeof input.adminName === 'string' ? input.adminName.trim() : '';
  const adminEmail = typeof input.adminEmail === 'string' ? input.adminEmail.trim().toLowerCase() : '';

  if (!name || !type || !adminName || !adminEmail) {
    throw new Error('Missing required fields: institution name, type, adminName, and adminEmail are required.');
  }

  if (!isValidEmailFormat(adminEmail)) {
    throw new Error('Invalid administrator email address format.');
  }

  const officialEmail = typeof input.officialEmail === 'string' ? input.officialEmail.trim().toLowerCase() : adminEmail;
  if (officialEmail && !isValidEmailFormat(officialEmail)) {
    throw new Error('Invalid institution official email address format.');
  }

  // Prevent duplicate institution name
  const allInstitutions = await db.institutions.findMany();
  const duplicateInst = allInstitutions.find(
    (inst: any) => typeof inst?.name === 'string' && inst.name.trim().toLowerCase() === name.toLowerCase()
  );
  if (duplicateInst) {
    throw new Error(`An institution named "${name}" already exists (ID: ${duplicateInst.id}).`);
  }

  // Determine & verify unique institutionId
  let institutionId = '';
  if (typeof input.institutionId === 'string' && input.institutionId.trim()) {
    const cleanCustomId = input.institutionId.trim();
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(cleanCustomId) || cleanCustomId === 'default') {
      throw new Error('Custom institutionId must be 4-64 alphanumeric/hyphen/underscore characters and cannot be "default".');
    }
    const existingById = await db.institutions.findById(cleanCustomId);
    if (existingById) {
      throw new Error(`Institution ID "${cleanCustomId}" is already in use.`);
    }
    institutionId = cleanCustomId;
  } else {
    institutionId = await generateUniqueInstitutionId(name);
  }

  // Ensure temporary password meets strict policy
  const temporaryPassword =
    typeof input.temporaryPassword === 'string' && input.temporaryPassword.length > 0
      ? input.temporaryPassword
      : generateSecureTemporaryPassword(16);

  if (
    temporaryPassword.length < 8 ||
    !/[A-Z]/.test(temporaryPassword) ||
    !/[a-z]/.test(temporaryPassword) ||
    !/[0-9]/.test(temporaryPassword) ||
    !/[^A-Za-z0-9]/.test(temporaryPassword)
  ) {
    throw new Error(
      'Temporary password must be at least 8 characters and include uppercase, lowercase, numeric, and special characters.'
    );
  }

  const rawUsername =
    typeof input.adminUsername === 'string' && input.adminUsername.trim()
      ? input.adminUsername.trim().toLowerCase()
      : adminEmail;

  const passwordHash = await bcrypt.hash(temporaryPassword, 10);

  const createdInstitution = await db.institutions.create({
    id: institutionId,
    name,
    type,
    category: (input.category || '').trim(),
    address: (input.address || '').trim(),
    city: (input.city || '').trim(),
    state: (input.state || '').trim(),
    country: (input.country || '').trim(),
    postalCode: (input.postalCode || '').trim(),
    website: (input.website || '').trim(),
    logo: (input.logo || '').trim(),
    officialEmail,
    contactNumber: (input.contactNumber || '').trim(),
    description: (input.description || '').trim(),
    isTest: Boolean(input.isTest),
    status: input.isTest ? 'test' : 'active',
  });

  try {
    const createdAdmin = await db.staff.create({
      name: adminName,
      email: adminEmail,
      username: rawUsername,
      password: passwordHash,
      departmentKey: 'administration',
      role: 'superadmin',
      institutionId: createdInstitution.id,
      phone: (input.adminPhone || '').trim(),
      designation: (input.adminDesignation || 'Institution Administrator').trim(),
      status: 'active',
      disabled: false,
      forcePasswordChange: true,
      passwordType: 'temporary',
      failedLoginAttempts: 0,
    });

    await ensureDepartmentsExist(createdInstitution.id);

    await db.auditLogs.create({
      adminId: 'platform-superadmin',
      adminName: 'Platform Super Admin',
      actionType: 'PROVISION_INSTITUTION',
      departmentKey: 'administration',
      details: `Private Super Admin provisioned institution "${createdInstitution.name}" (${createdInstitution.id}) with initial Admin ${adminEmail}. Temporary password change required on first login.`,
      institutionId: createdInstitution.id,
    });

    return {
      institution: createdInstitution,
      institutionId: createdInstitution.id,
      admin: {
        id: createdAdmin.id,
        name: createdAdmin.name,
        email: createdAdmin.email,
        username: createdAdmin.username || createdAdmin.email,
        role: 'superadmin',
        institutionId: createdInstitution.id,
        forcePasswordChange: true,
        passwordType: 'temporary',
      },
      temporaryPassword,
    };
  } catch (err) {
    // Roll back partially created institution so no orphaned institution exists without an admin
    try {
      await db.institutions.delete(createdInstitution.id);
    } catch {}
    throw err;
  }
}
