import axios from 'axios';

// All API calls go through this client. Vite proxies /api to the backend in dev,
// and withCredentials sends the httpOnly auth cookie.
export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 15000,
});

/** Pulls the server's { error: { message } } text out of an Axios error. */
export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err?.response) return 'Cannot reach the server. Check your connection and try again.';
  return err.response.data?.error?.message ?? fallback;
}

/** Server validation details as { "company.gstin": "message" } for inline field errors. */
export function fieldErrors(err) {
  const details = err?.response?.data?.error?.details;
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(details.map((d) => [d.field, d.message]));
}
