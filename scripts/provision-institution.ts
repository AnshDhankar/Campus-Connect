import 'dotenv/config';
import readline from 'readline';
import { connectToDatabase, closeDatabase } from '../src/server/db';
import { provisionInstitutionByPlatformSuperAdmin } from '../src/server/institutionProvisioning';

function parseCliArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx).trim();
        const val = token.slice(eqIdx + 1).trim();
        args[key] = val;
      } else {
        const key = token.slice(2).trim();
        const nextVal = argv[i + 1];
        if (nextVal && !nextVal.startsWith('--')) {
          args[key] = nextVal.trim();
          i++;
        } else {
          args[key] = 'true';
        }
      }
    }
  }
  return args;
}

async function promptIfMissing(
  rl: readline.Interface | null,
  current: string | undefined,
  label: string,
  required = false,
  defaultValue = ''
): Promise<string> {
  if (current !== undefined && current.trim() !== '') {
    return current.trim();
  }
  if (!rl) {
    if (required && !defaultValue) {
      throw new Error(`Missing required CLI option for ${label}`);
    }
    return defaultValue;
  }
  while (true) {
    const answer = await new Promise<string>((resolve) => {
      const suffix = defaultValue ? ` [${defaultValue}]` : '';
      rl.question(`${label}${suffix}: `, (ans) => resolve(ans.trim()));
    });
    const finalVal = answer || defaultValue;
    if (!required || finalVal) {
      return finalVal;
    }
    console.error(`  -> ${label} is required.`);
  }
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help === 'true' || args.h === 'true') {
    console.log(`
CampusConnect — Private Super Admin Institution Provisioning CLI
Usage:
  npm run provision:institution -- --name "Example University" --type "University" --admin-name "Dr. Jane Doe" --admin-email "admin@example.edu"

Optional flags:
  --category "Public / Private"
  --city "New Delhi"
  --state "Delhi"
  --country "India"
  --website "https://example.edu"
  --official-email "info@example.edu"
  --contact-number "+91 ..."
  --admin-username "admin.example"
  --institution-id "inst-custom-id"
  --non-interactive
`);
    process.exit(0);
  }

  const isInteractive = args['non-interactive'] !== 'true' && Boolean(process.stdin.isTTY);
  const rl = isInteractive
    ? readline.createInterface({ input: process.stdin, output: process.stdout })
    : null;

  try {
    const name = await promptIfMissing(rl, args.name, 'Institution Name', true);
    const type = await promptIfMissing(rl, args.type, 'Institution Type (University/College/Institute/School)', true, 'University');
    const adminName = await promptIfMissing(rl, args['admin-name'] || args.adminName, 'Initial Admin Full Name', true);
    const adminEmail = await promptIfMissing(rl, args['admin-email'] || args.adminEmail, 'Initial Admin Email', true);
    const adminUsername = await promptIfMissing(rl, args['admin-username'] || args.adminUsername, 'Initial Admin Username (optional, defaults to email)', false, adminEmail.toLowerCase());
    const city = await promptIfMissing(rl, args.city, 'City (optional)', false, '');
    const state = await promptIfMissing(rl, args.state, 'State (optional)', false, '');
    const country = await promptIfMissing(rl, args.country, 'Country (optional)', false, 'India');
    const website = await promptIfMissing(rl, args.website, 'Website URL (optional)', false, '');
    const officialEmail = await promptIfMissing(rl, args['official-email'] || args.officialEmail, 'Institution Official Email (optional)', false, adminEmail.toLowerCase());
    const contactNumber = await promptIfMissing(rl, args['contact-number'] || args.contactNumber, 'Contact Phone (optional)', false, '');

    if (rl) {
      rl.close();
    }

    const connected = await connectToDatabase(true);
    if (!connected) {
      throw new Error('Could not connect to database. Verify STORAGE_MODE / MONGODB_URI in your environment.');
    }

    const result = await provisionInstitutionByPlatformSuperAdmin({
      name,
      type,
      category: args.category,
      city,
      state,
      country,
      website,
      officialEmail,
      contactNumber,
      adminName,
      adminEmail,
      adminUsername,
      institutionId: args['institution-id'] || args.institutionId,
    });

    console.log('\n====================================================================');
    console.log(' INSTITUTION PROVISIONED SUCCESSFULLY (SUPER ADMIN HANDOFF RECEIPT)');
    console.log('====================================================================');
    console.log(` Institution Name   : ${result.institution.name}`);
    console.log(` Institution ID     : ${result.institutionId}`);
    console.log(` Admin Name         : ${result.admin.name}`);
    console.log(` Admin Login ID     : ${result.admin.email} (or username: ${result.admin.username})`);
    console.log(` Temporary Password : ${result.temporaryPassword}`);
    console.log(' Security Policy    : Admin will be forced to set a new password on first login.');
    console.log('====================================================================\n');
    console.log('NOTE: Store and share these credentials securely with the authorized institution Admin.');
    console.log('      This temporary password is only displayed once.\n');
  } finally {
    if (rl) {
      try { rl.close(); } catch {}
    }
    await closeDatabase();
  }
}

main().catch((err) => {
  console.error('\n[PROVISIONING FAILED]', err?.message || err);
  process.exit(1);
});
