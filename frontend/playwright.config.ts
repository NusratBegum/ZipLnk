import { createPublicKey, generateKeyPairSync } from 'node:crypto'
import { defineConfig, devices } from '@playwright/test'

// End-to-end suite: boots an isolated API (fresh SQLite file) and the Vite app on their own ports,
// then drives real Chromium at desktop and mobile sizes. Run with: npm run e2e
export const API = 'http://localhost:8001'
export const WEB = 'http://localhost:5174'

// Sign-in tokens are signed with a key made for this run (e2e/clerk.ts); the API gets the public half.
// Workers load this file too and inherit the first key through the environment.
process.env.E2E_CLERK_KEY ??= generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: WEB,
    trace: 'off',
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  projects: [
    { name: 'api', testMatch: /(api|rate-limit)\.spec\.ts/ },
    { name: 'desktop', testMatch: /ui\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', testMatch: /ui\.spec\.ts/, use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'rm -f e2e.db && uv run uvicorn app.main:app --port 8001',
      cwd: '../backend',
      url: `${API}/health`,
      reuseExistingServer: false,
      env: {
        DATABASE_URL: 'sqlite+aiosqlite:///./e2e.db',
        BASE_URL: API,
        FRONTEND_URL: WEB,
        CORS_ORIGINS: JSON.stringify([WEB]),
        SHORTEN_RATE_LIMIT: '40',
        CLERK_JWT_KEY: createPublicKey(process.env.E2E_CLERK_KEY).export({ type: 'spki', format: 'pem' }) as string,
        CLERK_SECRET_KEY: 'sk_test_unused',
      },
    },
    {
      command: 'npx vite --config e2e/vite.config.ts --port 5174 --strictPort',
      url: WEB,
      reuseExistingServer: false,
      env: { VITE_API_URL: API },
    },
  ],
})
