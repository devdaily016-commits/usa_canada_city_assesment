import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    // Each file creates and seeds its own database before its tests run.
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
