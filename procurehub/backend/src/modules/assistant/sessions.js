// Short chat memory for AI-A: the last few turns per (user, session), in memory only.
// Keyed by user id as well, so one user can never read another user's session.
import { business } from '../../config/business.js';

const { sessionTurns, sessionTtlMinutes, maxSessions } = business.ai.assistant;
const sessions = new Map(); // key -> { turns: [{ message, understood }], touchedAt }

const keyOf = (userId, sessionId) => `${userId}:${sessionId}`;
const expired = (s, now) => now - s.touchedAt > sessionTtlMinutes * 60 * 1000;

/** Earlier turns of this session, oldest first. */
export function getTurns(userId, sessionId, now = Date.now()) {
  const key = keyOf(userId, sessionId);
  const session = sessions.get(key);
  if (!session) return [];
  if (expired(session, now)) {
    sessions.delete(key);
    return [];
  }
  return session.turns.map((t) => ({ ...t }));
}

/** Adds a turn and keeps only the newest `sessionTurns`. */
export function rememberTurn(userId, sessionId, turn, now = Date.now()) {
  const key = keyOf(userId, sessionId);
  const turns = [...(sessions.get(key)?.turns ?? []), turn].slice(-sessionTurns);
  sessions.delete(key); // re-insert so Map order is "least recently used first"
  sessions.set(key, { turns, touchedAt: now });
  while (sessions.size > maxSessions) sessions.delete(sessions.keys().next().value);
}

export function clearSessions() {
  sessions.clear();
}
