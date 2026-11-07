import { defineConfig, devices } from '@playwright/test'

// End-to-end suite: boots an isolated API (fresh SQLite file) and the Vite app on their own ports,
// then drives real Chromium at desktop and mobile sizes. Run with: npm run e2e
export const API = 'http://localhost:8001'
export const WEB = 'http://localhost:5174'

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
    { name: 'api', testMatch: /api\.spec\.ts/ },
    { name: 'desktop', testMatch: /ui\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', testMatch: /ui\.spec\.ts/, use: { ...devices['Pixel 7'] } },
    // Exhausts the per-client budget, so it must run after everything else that creates links.
    { name: 'rate-limit', testMatch: /rate-limit\.spec\.ts/, dependencies: ['api', 'desktop', 'mobile'] },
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
      },
    },
    {
      command: 'npx vite --port 5174 --strictPort',
      url: WEB,
      reuseExistingServer: false,
      env: { VITE_API_URL: API },
    },
  ],
})
