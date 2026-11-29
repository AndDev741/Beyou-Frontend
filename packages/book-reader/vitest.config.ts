import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  test: {
    globals: true,
    // The pure helpers run in node; the one DOM test opts into jsdom with a file comment.
    environment: 'node',
    mockReset: true,
  },
  resolve: {
    alias: {
      '@beyou/types': fileURLToPath(new URL('../types/src', import.meta.url)),
    },
  },
});
