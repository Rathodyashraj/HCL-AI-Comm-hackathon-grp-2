import { withOrg } from '../../db/withOrg.js';

const toJson = (row) => ({
  id: row.id,
  type: row.type,
  message: row.message,
  link: row.link,
  read: row.readAt !== null,
  createdAt: row.createdAt.toISOString(),
});

/** The caller's notifications, newest first, with the unread count. */
export function list(user, { unreadOnly, size }) {
  return withOrg(user.organizationId, async (tx) => {
    const mine = { userId: user.id };
    const [items, unreadCount] = await Promise.all([
      tx.notification.findMany({
        where: { ...mine, ...(unreadOnly && { readAt: null }) },
        orderBy: { createdAt: 'desc' },
        take: size,
      }),
      tx.notification.count({ where: { ...mine, readAt: null } }),
    ]);
    return { items: items.map(toJson), unreadCount };
  });
}

export function markRead(user, id) {
  return withOrg(user.organizationId, async (tx) => {
    await tx.notification.updateMany({
      where: { id, userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
  });
}

export function markAllRead(user) {
  return withOrg(user.organizationId, async (tx) => {
    await tx.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
  });
}
