// A fake Gemini for tests: queue canned replies, then inspect what was sent.
//
//   const gemini = installFakeGemini([
//     { reply: 'hi', ok: true },          // object -> sent back as JSON text
//     'not json',                         // string -> sent back as-is (invalid output)
//     { error: { status: 429 } },         // HTTP error from the API
//     { hang: true },                     // never answers (hits the timeout)
//     (request) => '{"ok":true}',         // function -> computed reply
//   ]);
//   ... gemini.calls[0].contents ...
//   gemini.restore();
import { setGeminiClient } from '../../src/ai/gemini.js';

export function installFakeGemini(replies = []) {
  const queue = [...replies];
  const calls = [];

  setGeminiClient({
    async generate(request) {
      calls.push(request);
      if (queue.length === 0) throw new Error('Fake Gemini: no reply queued for this call.');
      const next = queue.shift();
      if (typeof next === 'function') return next(request);
      if (typeof next === 'string') return next;
      if (next?.hang) {
        return new Promise((_, reject) =>
          request.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        );
      }
      if (next?.error) {
        throw Object.assign(new Error(next.error.message ?? `HTTP ${next.error.status}`), {
          status: next.error.status,
        });
      }
      return JSON.stringify(next);
    },
  });

  return {
    calls,
    /** Queue more replies. */
    push: (...more) => queue.push(...more),
    /** Replies not used yet. */
    remaining: () => queue.length,
    restore: () => setGeminiClient(null),
  };
}
