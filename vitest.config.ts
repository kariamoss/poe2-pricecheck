import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@poe2-pricecheck/core/node': resolve(__dirname, 'packages/core/src/adapters/index.ts'),
      '@poe2-pricecheck/core': resolve(__dirname, 'packages/core/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'packages/*/test/**/*.test.ts',
      'apps/*/test/**/*.test.ts',
      'apps/*/src/**/__tests__/**/*.test.ts',
      'scripts/**/*.test.mjs',
    ],
  },
});
