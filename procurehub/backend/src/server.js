import { env } from './config/env.js';
import { createApp } from './app.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`ProcureHub API listening on http://localhost:${env.PORT}`);
});

// Cron jobs (approval reminders) are started here from Phase 5.

function shutdown(signal) {
  console.log(`${signal} received, closing server.`);
  server.close(() => process.exit(0));
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
