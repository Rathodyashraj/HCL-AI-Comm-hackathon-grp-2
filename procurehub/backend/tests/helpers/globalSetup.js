// Runs once before all tests: wipes and seeds the database from TEST_DATABASE_URL.
export default async function setup() {
  process.env.NODE_ENV = 'test';
  // Seed the knowledge documents with the offline topic embedder (same as the tests use).
  const { useTopicEmbedder } = await import('./topicEmbedder.js');
  useTopicEmbedder();
  const { resetDatabase } = await import('../../prisma/reset.js');
  await resetDatabase({ log: () => {} });
}
