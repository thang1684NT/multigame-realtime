import { defineConfig } from '@playwright/test'

process.env.NO_PROXY = '127.0.0.1,localhost'

const e2eApiPort = Number(process.env.E2E_API_PORT ?? 3009)
const e2eClientPort = Number(process.env.E2E_CLIENT_PORT ?? 5179)
const baseURL = `http://127.0.0.1:${e2eClientPort}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm run db:test:setup -w server && npx --prefix apps/server tsx apps/server/src/main.ts',
      port: e2eApiPort,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        ...process.env,
        NO_PROXY: '127.0.0.1,localhost',
        DATABASE_URL: 'file:./e2e.db',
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
      reuseExistingServer: !process.env.CI,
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
