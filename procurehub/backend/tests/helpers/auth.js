import request from 'supertest';
import { expect } from 'vitest';

export const DEMO_PASSWORD = 'Demo@1234';

export const DEMO_USERS = Object.freeze({
  rohan: 'rohan.mehta@meridian-ind.example',
  meera: 'meera.pillai@meridian-ind.example',
  suresh: 'suresh.menon@meridian-ind.example',
  kavita: 'kavita.rao@meridian-ind.example',
  neeraj: 'neeraj.bhat@meridian-ind.example',
  vikram: 'vikram.shah@meridian-ind.example',
  cfo: 'cfo@meridian-ind.example',
  admin: 'admin@meridian-ind.example',
  anand: 'anand.kulkarni@zenith-tex.example',
});

/** Signs in and returns the Set-Cookie header to send with later requests. */
export async function loginCookie(app, email, password = DEMO_PASSWORD) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status, `login failed for ${email}: ${JSON.stringify(res.body)}`).toBe(200);
  return res.headers['set-cookie'];
}
