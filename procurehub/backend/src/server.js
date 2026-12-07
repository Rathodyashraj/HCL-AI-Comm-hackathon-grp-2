import { env } from './config/env.js';
import { createApp } from './app.js';
import { disconnectAll } from './db/prisma.js';
import { startApprovalReminderJob } from './jobs/approvalReminders.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`ProcureHub API listening on http://localhost:${env.PORT}`);
});

// Approval reminders (24 h) and overdue flags (48 h), checked every 15 minutes.
const reminderJob = startApprovalReminderJob();

function shutdown(signal) {
  console.log(`${signal} received, closing server.`);
  reminderJob.stop();
  server.close(async () => {
    await disconnectAll();
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
