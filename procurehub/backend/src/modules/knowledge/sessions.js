// Follow-up memory for AI-B: the last few questions per (user, session), in memory only.
// Keyed by user id as well, so one user can never read another user's session.
import { business } from '../../config/business.js';

const { sessionTurns, sessionTtlMinutes, maxSessions } = business.ai.retrieval;
const sessions = new Map(); // key -> { turns: [{ question, standalone }], touchedAt }

const keyOf = (userId, sessionId) => `${userId}:${sessionId}`;

export function getTurns(userId, sessionId, now = Date.now()) {
  const key = keyOf(userId, sessionId);
  const session = sessions.get(key);
  if (!session) return [];
  if (now - session.touchedAt > sessionTtlMinutes * 60 * 1000) {
    sessions.delete(key);
    return [];
  }
  return session.turns.map((t) => ({ ...t }));
}

export function rememberTurn(userId, sessionId, turn, now = Date.now()) {
  const key = keyOf(userId, sessionId);
  const turns = [...(sessions.get(key)?.turns ?? []), turn].slice(-sessionTurns);
  sessions.delete(key);
  sessions.set(key, { turns, touchedAt: now });
  while (sessions.size > maxSessions) sessions.delete(sessions.keys().next().value);
}

export function clearSessions() {
  sessions.clear();
}
