import { defineConfig } from 'vitest/config';
import FixedOrderSequencer from './tests/helpers/sequencer.js';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // Rebuilds and seeds the TEST database once per run.
    globalSetup: ['tests/helpers/globalSetup.js'],
    // Offline topic embedder instead of the real model.
    setupFiles: ['tests/helpers/setupEmbedder.js'],
    // Test files share one database, so run them one at a time.
    fileParallelism: false,
    sequence: { sequencer: FixedOrderSequencer },
    testTimeout: 20000,
  },
});
