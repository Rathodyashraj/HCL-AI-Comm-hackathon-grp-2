// npm run ai:ping
// Sends one tiny request to Gemini through the shared client and prints the JSON reply.
// Checks the key, the model name and the JSON response schema, nothing else.
import { z } from 'zod';
import { env } from '../src/config/env.js';
import { AiUnavailableError, generateJson } from '../src/ai/gemini.js';

const schema = z.object({ reply: z.string(), ok: z.boolean() });

try {
  console.log(`Calling ${env.GEMINI_MODEL} (AI_ENABLED=${env.AI_ENABLED})...`);
  const result = await generateJson({
    promptName: 'ping',
    input: { message: 'ping from ProcureHub' },
    schema,
  });
  console.log(JSON.stringify(result.data, null, 2));
  console.log(`OK: valid JSON in ${result.latencyMs} ms (${result.attempts} attempt).`);
  process.exit(0);
} catch (err) {
  if (err instanceof AiUnavailableError) {
    const hint = {
      NO_KEY:
        'Put your key from https://aistudio.google.com/apikey in backend/.env as GEMINI_API_KEY.',
      DISABLED: 'Set AI_ENABLED=true in backend/.env.',
      UPSTREAM: 'Check the key and that GEMINI_MODEL is a model listed in Google AI Studio.',
      RATE_LIMITED: 'The free tier limit was hit. Wait a minute and try again.',
    }[err.reason];
    console.error(`AI not available (${err.reason}): ${err.message}`);
    if (err.cause?.message) console.error(`Details: ${err.cause.message.slice(0, 300)}`);
    if (hint) console.error(hint);
  } else {
    console.error(err);
  }
  process.exit(1);
}
