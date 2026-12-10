import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    setupFiles: ['./test/e2e-database-setup.ts'],
    include: ['**/*.e2e-spec.ts'],
  },
});
