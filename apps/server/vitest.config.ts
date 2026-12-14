import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    include: ['src/tests/**/*.test.ts'],
    // Password re-entry for sensitive admin actions is switched on by the tests that cover it (admin-batch2).
    env: { ADMIN_STEP_UP_REQUIRED: '0' },
  },
})
