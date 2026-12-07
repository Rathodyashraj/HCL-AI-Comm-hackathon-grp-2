import { api } from './client.js';

/** AI-A. Amounts in the reply are whole rupees (the brief's contract), not paise. */
export async function askAssistant(message, sessionId) {
  const { data } = await api.post(
    '/ai/assistant',
    { message, ...(sessionId && { sessionId }) },
    {
      // Two model calls of up to 8 s each, plus one retry.
      timeout: 45000,
    },
  );
  return data;
}
