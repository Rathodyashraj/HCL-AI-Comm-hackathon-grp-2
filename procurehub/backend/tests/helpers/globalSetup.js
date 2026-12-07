// Runs once before all tests: wipes and seeds the database from TEST_DATABASE_URL.
export default async function setup() {
  process.env.NODE_ENV = 'test';
  const { resetDatabase } = await import('../../prisma/reset.js');
  await resetDatabase({ log: () => {} });
}
