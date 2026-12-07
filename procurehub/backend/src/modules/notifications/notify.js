/**
 * Creates in-app notifications inside the caller's transaction (tx), so they only
 * exist if the change they describe is saved.
 */
export async function notifyUsers(tx, { organizationId, userIds, type, message, link = null }) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  await tx.notification.createMany({
    data: unique.map((userId) => ({ organizationId, userId, type, message, link })),
  });
}

/** Active users of the company with an approver title, e.g. every DEPT_HEAD. */
export async function usersWithTitle(tx, { organizationId, title, excludeUserId }) {
  const users = await tx.user.findMany({
    where: {
      organizationId,
      title,
      status: 'ACTIVE',
      ...(excludeUserId && { id: { not: excludeUserId } }),
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
}
