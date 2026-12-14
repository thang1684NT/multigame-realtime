import { defineConfig } from '@playwright/test'

process.env.NO_PROXY = '127.0.0.1,localhost'

const e2eApiPort = Number(process.env.E2E_API_PORT ?? 3009)
const e2eClientPort = Number(process.env.E2E_CLIENT_PORT ?? 5179)
const baseURL = `http://127.0.0.1:${e2eClientPort}`
const group = process.env.E2E_GROUP === 'engagement' ? 'engagement' : 'platform'
const engagement = /engagement\.spec\.ts$/

export default defineConfig({
  testDir: './e2e',
  testMatch: process.env.E2E_GROUP === 'engagement' ? engagement : undefined,
  testIgnore: process.env.E2E_GROUP === 'platform' ? engagement : undefined,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  outputDir: `test-results/${group}`,
  reporter: [['list'], ['html', { open: 'never', outputFolder: `playwright-report/${group}` }]],
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm run db:test:setup -w server && npx --prefix apps/server tsx apps/server/src/main.ts',
      port: e2eApiPort,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...process.env,
        NO_PROXY: '127.0.0.1,localhost',
        DATABASE_URL: `file:./${process.env.E2E_DATABASE_NAME ?? `e2e-${group}.db`}`,
        LOCAL_TEST_DATABASE: '1',
        ALLOWED_ORIGINS: baseURL,
        REDIS_URL: '',
        PORT: String(e2eApiPort),
        // Test-only admin bootstrapped into the throwaway e2e.db for e2e/admin-flow.spec.ts.
        ADMIN_USERNAME: process.env.E2E_ADMIN_USERNAME ?? 'e2e_admin',
        ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD ?? 'E2e-admin-password-42',
        ADMIN_DISPLAY_NAME: 'E2E Admin',
      },
    },
    {
      command: 'npx --prefix apps/client vite apps/client --bypass-lock',
      port: e2eClientPort,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...process.env,
        NO_PROXY: '127.0.0.1,localhost',
        VITE_PORT: String(e2eClientPort),
        API_PROXY_TARGET: `http://127.0.0.1:${e2eApiPort}`,
      },
    },
  ],
})
