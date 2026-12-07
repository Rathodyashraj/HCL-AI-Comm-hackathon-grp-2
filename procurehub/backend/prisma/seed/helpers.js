import { rupeesToPaise } from '../../src/utils/money.js';

/** INR whole rupees -> BigInt paise. */
export const inr = rupeesToPaise;

/** A calendar date for @db.Date columns: date('2026-11-25'). */
export const date = (isoDate) => new Date(`${isoDate}T00:00:00.000Z`);

/** A timestamp in Indian Standard Time: ist('2026-11-13', '10:30'). */
export const ist = (isoDate, time = '10:00') => new Date(`${isoDate}T${time}:00+05:30`);

export const addDays = (d, days) => new Date(d.getTime() + days * 24 * 60 * 60 * 1000);
export const addHours = (d, hours) => new Date(d.getTime() + hours * 60 * 60 * 1000);

/** Small deterministic random generator so every seed run is identical. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Whole number in [min, max] from a seededRandom() generator. */
export const randomInt = (rand, min, max) => min + Math.floor(rand() * (max - min + 1));
