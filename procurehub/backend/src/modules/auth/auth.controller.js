import { AppError, ErrorCode } from '../../utils/errors.js';
import * as authService from './auth.service.js';
import { SESSION_COOKIE, clearCookieOptions, sessionCookieOptions, signSession } from './token.js';

export async function register(req, res) {
  const result = await authService.registerOrganization(req.body);
  res.status(201).json(result);
}

export async function login(req, res) {
  const user = await authService.login(req.body);
  res.cookie(
    SESSION_COOKIE,
    signSession({ ...user, organizationId: user.organization.id }),
    sessionCookieOptions,
  );
  res.json({ user });
}

export function logout(_req, res) {
  res.clearCookie(SESSION_COOKIE, clearCookieOptions);
  res.status(204).end();
}

export async function me(req, res) {
  res.json({ user: await authService.getSessionUser(req.user) });
}

/** Demo helper: re-run the simulated GST check for the caller's own company. */
export async function verifyGstin(req, res) {
  if (req.valid.params.orgId !== req.user.organizationId) {
    throw new AppError(ErrorCode.FORBIDDEN, 'You can only verify your own company.', 403);
  }
  const org = await authService.verifyOrganization(req.user.organizationId, req.user.id);
  res.json({
    organization: {
      id: org.id,
      orgCode: org.orgCode,
      legalName: org.legalName,
      status: org.status,
      verificationNote: org.verificationNote,
    },
  });
}
