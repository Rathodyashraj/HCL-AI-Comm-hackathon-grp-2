import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // Rebuilds and seeds the TEST database once per run.
    globalSetup: ['tests/helpers/globalSetup.js'],
    // Test files share one database, so run them one at a time.
    fileParallelism: false,
    testTimeout: 20000,
  },
});
