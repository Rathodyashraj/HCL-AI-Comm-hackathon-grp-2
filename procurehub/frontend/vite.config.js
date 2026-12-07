import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin /api calls, so the httpOnly auth cookie just works in dev.
    proxy: {
      '/api': { target: 'http://localhost:4000' },
    },
  },
});
