import { env } from '../config/env.js';

// Calendar dates (@db.Date columns) are handled as Date objects at UTC midnight.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's calendar date in India. DEMO_TODAY in .env overrides it so dates match the brief. */
export function today() {
  if (env.DEMO_TODAY) return new Date(`${env.DEMO_TODAY}T00:00:00.000Z`);
  const ist = new Date(Date.now() + IST_OFFSET_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
}

export const addDays = (date, days) => new Date(date.getTime() + days * DAY_MS);

/** Date -> "2026-11-25" (null-safe). */
export const toIsoDate = (date) => (date ? date.toISOString().slice(0, 10) : null);

const DAY_FORMAT = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Calendar date -> "5 Dec 2026" for messages. */
export const formatDay = (date) => DAY_FORMAT.format(date);

/** "2026-12-16" -> Date at UTC midnight, or null if not a real calendar date. */
export function parseIsoDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text ?? '')) return null;
  const date = new Date(`${text}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || toIsoDate(date) !== text ? null : date;
}
