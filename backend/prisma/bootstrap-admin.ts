import { Prisma, PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { isEmail } from 'class-validator';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import 'dotenv/config';

const BCRYPT_COST = 12;
const TERMS_VERSION = '0.4';
const LOGIN_PATH = '/system-admin';
const prisma = new PrismaClient();

export type BootstrapAdminInput = {
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber?: string;
  password: string;
};

export class BootstrapAdminError extends Error {}

export function validateBootstrapAdminInput(input: BootstrapAdminInput): void {
  if (input.email.length > 254 || !isEmail(input.email)) {
    throw new BootstrapAdminError(
      'BOOTSTRAP_ADMIN_EMAIL must be a valid email address',
    );
  }
  if (!input.firstName || input.firstName.length > 60) {
    throw new BootstrapAdminError(
      'BOOTSTRAP_ADMIN_FIRST_NAME must contain 1 to 60 characters',
    );
  }
  if (!input.lastName || input.lastName.length > 60) {
    throw new BootstrapAdminError(
      'BOOTSTRAP_ADMIN_LAST_NAME must contain 1 to 60 characters',
    );
  }
  if (input.phoneNumber && input.phoneNumber.length > 32) {
    throw new BootstrapAdminError(
      'BOOTSTRAP_ADMIN_PHONE must not exceed 32 characters',
    );
  }
  if (
    input.password.length < 8 ||
    input.password.length > 72 ||
    !/[A-Za-z]/.test(input.password) ||
    !/\d/.test(input.password)
  ) {
    throw new BootstrapAdminError(
      'Password must be 8 to 72 characters and contain letters and numbers',
    );
  }
}

export async function createBootstrapAdmin(
  input: BootstrapAdminInput,
  client: PrismaClient = prisma,
): Promise<void> {
  validateBootstrapAdminInput(input);
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);

  await client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('naillog:bootstrap-admin'))::text`;
    const activeAdmin = await tx.systemAdminGrant.findFirst({
      where: {
        revokedAt: null,
        user: { is: { status: 'active' } },
        email: { isUserActive: true },
      },
      select: { id: true },
    });
    if (activeAdmin) {
      throw new BootstrapAdminError(
        'An active system administrator already exists; bootstrap refused.',
      );
    }

    const user = await tx.user.create({
      data: {
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        phoneNumber: input.phoneNumber || null,
        status: 'active',
        termsVersion: TERMS_VERSION,
        termsAcceptedAt: new Date(),
      },
      select: { id: true },
    });
    const email = await tx.userEmailAddress.create({
      data: { userId: user.id, email: input.email },
      select: { id: true },
    });
    await tx.systemAdminGrant.create({
      data: {
        userId: user.id,
        emailAddressId: email.id,
      },
    });
    await tx.auditLog.create({
      data: {
        userId: user.id,
        roleAtTime: 'system_admin',
        action: 'CREATED',
        itemType: 'user',
        itemId: user.id,
        changes: { status: 'active', systemAdmin: true },
        interface: 'system_admin_web',
        device: 'bootstrap-cli',
      },
    });
  });
}

async function promptForText(name: string, label: string): Promise<string> {
  const configured = process.env[name]?.trim();
  if (configured) return configured;
  const readline = createInterface({ input: stdin, output: stdout });
  try {
    return (await readline.question(`${label}: `)).trim();
  } finally {
    readline.close();
  }
}

async function promptForHiddenPassword(): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new BootstrapAdminError(
      'Set BOOTSTRAP_ADMIN_PASSWORD when running without an interactive terminal.',
    );
  }

  const prompt = (label: string): Promise<string> =>
    new Promise((resolve, reject) => {
      stdout.write(`${label}: `);
      stdin.setRawMode(true);
      stdin.resume();
      let value = '';
      const onData = (chunk: Buffer) => {
        for (const character of chunk.toString('utf8')) {
          if (character === '\u0003') {
            cleanup();
            reject(new BootstrapAdminError('Password prompt cancelled.'));
            return;
          }
          if (character === '\r' || character === '\n') {
            cleanup();
            stdout.write('\n');
            resolve(value);
            return;
          }
          if (character === '\u007f' || character === '\b') {
            value = value.slice(0, -1);
          } else {
            value += character;
          }
        }
      };
      const cleanup = () => {
        stdin.off('data', onData);
        stdin.setRawMode(false);
      };
      stdin.on('data', onData);
    });

  const password = await prompt('Password');
  const confirmation = await prompt('Confirm password');
  if (password !== confirmation) {
    throw new BootstrapAdminError('The entered passwords do not match.');
  }
  return password;
}

async function main(): Promise<void> {
  const email = await promptForText('BOOTSTRAP_ADMIN_EMAIL', 'Admin email');
  const firstName = await promptForText(
    'BOOTSTRAP_ADMIN_FIRST_NAME',
    'First name',
  );
  const lastName = await promptForText(
    'BOOTSTRAP_ADMIN_LAST_NAME',
    'Last name',
  );
  const phoneNumber = process.env.BOOTSTRAP_ADMIN_PHONE?.trim() || undefined;
  const password =
    process.env.BOOTSTRAP_ADMIN_PASSWORD || (await promptForHiddenPassword());
  const frontendUrl = process.env.FRONTEND_URL;
  if (!frontendUrl) {
    throw new BootstrapAdminError(
      'FRONTEND_URL is required to display the system-admin login page.',
    );
  }
  let loginUrl: URL;
  try {
    loginUrl = new URL(LOGIN_PATH, frontendUrl);
  } catch {
    throw new BootstrapAdminError('FRONTEND_URL must be a valid URL.');
  }

  await createBootstrapAdmin(
    { email: email.trim(), firstName, lastName, phoneNumber, password },
    prisma,
  );
  stdout.write(`Admin email: ${email.trim()}\nLogin page: ${loginUrl.href}\n`);
}

if (require.main === module) {
  void main()
    .catch((error: unknown) => {
      if (error instanceof BootstrapAdminError) {
        console.error(error.message);
      } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
        const target = error.meta?.target;
        const constraint =
          typeof target === 'string'
            ? target
            : Array.isArray(target) &&
                target.every((field) => typeof field === 'string')
              ? target.join(', ')
              : undefined;
        console.error(
          `Bootstrap admin failed due to a database constraint (${error.code}${constraint ? `: ${constraint}` : ''}); no changes were committed.`,
        );
      } else {
        console.error('Bootstrap admin failed; no changes were committed.');
      }
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
