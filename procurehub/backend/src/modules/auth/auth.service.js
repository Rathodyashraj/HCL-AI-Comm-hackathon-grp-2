import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prismaAdmin } from '../../db/prisma.js';
import { withOrg } from '../../db/withOrg.js';
import { business } from '../../config/business.js';
import { audit } from '../../utils/audit.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import { checkRegistry } from './registry.js';
import { homeFor } from './home.js';

// The auth module uses prismaAdmin on purpose: before sign-in there is no company context
// (registration, email lookup at login). Everything after sign-in goes through withOrg.

const invalidCredentials = () =>
  new AppError(ErrorCode.INVALID_CREDENTIALS, 'Email or password is incorrect.', 401);

/** Shape returned by /auth/login and /auth/me. */
export function toSessionUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    roles: user.roles,
    title: user.title,
    home: homeFor(user.roles),
    organization: {
      id: user.organization.id,
      orgCode: user.organization.orgCode,
      legalName: user.organization.legalName,
      status: user.organization.status,
      verificationNote: user.organization.verificationNote,
    },
    costCenter: user.costCenter
      ? { id: user.costCenter.id, code: user.costCenter.code, name: user.costCenter.name }
      : null,
  };
}

const userInclude = { organization: true, costCenter: true };

// ---------- Registration and verification ----------

const NAME_STOPWORDS = new Set(['private', 'limited', 'pvt', 'ltd', 'llp', 'the', 'and', 'of']);

/** "Aurora Components Private Limited" -> "AC-48213" (letters from the name, random digits). */
async function newOrgCode(legalName) {
  const words = legalName
    .toUpperCase()
    .replace(/[^A-Z ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !NAME_STOPWORDS.has(w.toLowerCase()));
  const prefix = (
    words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? 'CO').slice(0, 2)
  ).padEnd(2, 'X');
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = `${prefix}-${randomInt(10000, 100000)}`;
    const taken = await prismaAdmin.organization.findUnique({ where: { orgCode: code } });
    if (!taken) return code;
  }
  throw new Error('Could not generate a unique organization code.');
}

/**
 * Runs the simulated GST registry check. Match on GSTIN, legal name and state -> ACTIVE.
 * Otherwise the company stays PENDING_VERIFICATION with the reason saved.
 */
export async function verifyOrganization(orgId, actorId = null) {
  const org = await prismaAdmin.organization.findUniqueOrThrow({ where: { id: orgId } });
  if (org.status === 'ACTIVE') return org;

  const entry = await prismaAdmin.gstRegistryEntry.findUnique({ where: { gstin: org.gstin } });
  const result = checkRegistry(entry, org);

  return prismaAdmin.$transaction(async (tx) => {
    const updated = await tx.organization.update({
      where: { id: org.id },
      data: result.matched
        ? { status: 'ACTIVE', verifiedAt: new Date(), verificationNote: null }
        : { verificationNote: result.reason },
    });
    await audit(tx, {
      organizationId: org.id,
      actorId,
      action: result.matched ? 'ORGANIZATION_VERIFIED' : 'ORGANIZATION_VERIFICATION_FAILED',
      entity: 'Organization',
      entityId: org.id,
      details: result.matched ? { gstin: org.gstin } : { gstin: org.gstin, reason: result.reason },
    });
    return updated;
  });
}

/** Creates the company (PENDING_VERIFICATION) and its first user (Admin + Buyer), then verifies. */
export async function registerOrganization({ company, admin }) {
  if (await prismaAdmin.organization.findUnique({ where: { gstin: company.gstin } })) {
    throw new AppError(
      ErrorCode.GSTIN_ALREADY_REGISTERED,
      'This GSTIN is already registered.',
      409,
      [{ field: 'company.gstin', message: 'This GSTIN is already registered.' }],
    );
  }
  if (await prismaAdmin.user.findUnique({ where: { email: admin.email } })) {
    throw new AppError(
      ErrorCode.EMAIL_ALREADY_REGISTERED,
      'An account with this email already exists.',
      409,
      [{ field: 'admin.email', message: 'An account with this email already exists.' }],
    );
  }

  const passwordHash = await bcrypt.hash(admin.password, business.auth.bcryptCost);
  const orgCode = await newOrgCode(company.legalName);

  const { org, user } = await prismaAdmin.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: {
        orgCode,
        legalName: company.legalName,
        companyType: company.companyType,
        gstin: company.gstin,
        pan: company.pan,
        state: company.state,
        address: company.address,
        paymentTermsDays: company.paymentTermsDays,
        status: 'PENDING_VERIFICATION',
        verificationNote: 'Waiting for the GST registry check.',
      },
    });
    const user = await tx.user.create({
      data: {
        organizationId: org.id,
        name: admin.name,
        email: admin.email,
        mobile: admin.mobile,
        passwordHash,
        roles: ['ADMIN', 'BUYER'],
      },
    });
    await audit(tx, {
      organizationId: org.id,
      actorId: user.id,
      action: 'ORGANIZATION_REGISTERED',
      entity: 'Organization',
      entityId: org.id,
      details: { gstin: org.gstin, adminEmail: user.email },
    });
    return { org, user };
  });

  const verified = await verifyOrganization(org.id, user.id);
  return {
    organization: {
      id: verified.id,
      orgCode: verified.orgCode,
      legalName: verified.legalName,
      status: verified.status,
      verificationNote: verified.verificationNote,
    },
    user: { id: user.id, name: user.name, email: user.email, roles: user.roles },
  };
}

// ---------- Sign-in ----------

let dummyHashPromise;
/** Hash compared against when the email is unknown, so timing does not reveal which emails exist. */
const dummyHash = () =>
  (dummyHashPromise ??= bcrypt.hash('not-a-real-password', business.auth.bcryptCost));

function lockedError(lockedUntil, now) {
  const minutes = Math.max(1, Math.ceil((lockedUntil - now) / 60000));
  return new AppError(
    ErrorCode.ACCOUNT_LOCKED,
    `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    423,
  );
}

/** Checks email + password. Five failures lock the account for 15 minutes. */
export async function login({ email, password }, now = new Date()) {
  const user = await prismaAdmin.user.findUnique({ where: { email }, include: userInclude });
  if (!user) {
    await bcrypt.compare(password, await dummyHash());
    throw invalidCredentials();
  }
  if (user.lockedUntil && user.lockedUntil > now) throw lockedError(user.lockedUntil, now);

  const passwordOk = await bcrypt.compare(password, user.passwordHash);
  if (!passwordOk) {
    const { failedLoginCount } = await prismaAdmin.user.update({
      where: { id: user.id },
      data: { failedLoginCount: { increment: 1 } },
    });
    if (failedLoginCount >= business.auth.maxFailedLogins) {
      const lockedUntil = new Date(now.getTime() + business.auth.lockMinutes * 60000);
      await prismaAdmin.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: { failedLoginCount: 0, lockedUntil },
        });
        await audit(tx, {
          organizationId: user.organizationId,
          actorId: user.id,
          action: 'ACCOUNT_LOCKED',
          entity: 'User',
          entityId: user.id,
          details: { failedAttempts: failedLoginCount },
        });
      });
      throw lockedError(lockedUntil, now);
    }
    throw invalidCredentials();
  }

  if (user.status !== 'ACTIVE') throw invalidCredentials();

  const signedIn = await prismaAdmin.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now },
    include: userInclude,
  });
  return toSessionUser(signedIn);
}

/** Current user, read through withOrg (row-level security applies). */
export async function getSessionUser(sessionUser) {
  const user = await withOrg(sessionUser.organizationId, (tx) =>
    tx.user.findUnique({ where: { id: sessionUser.id }, include: userInclude }),
  );
  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(ErrorCode.UNAUTHENTICATED, 'Please sign in again.', 401);
  }
  return toSessionUser(user);
}
