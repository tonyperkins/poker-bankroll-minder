import { defineConfig, devices } from '@playwright/test';

const production = process.env.PBM_PWA === '1'
const baseURL = production ? 'http://127.0.0.1:4173' : 'http://localhost:5173'

export default defineConfig({
  testIgnore: production ? [] : ['**/offline.spec.ts'],
  testMatch: production ? '**/offline.spec.ts' : '**/*.spec.ts',
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile',
      use: { 
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: production ? 'npm run preview -- --host 127.0.0.1 --strictPort' : 'npm run dev',
    url: baseURL,
    reuseExistingServer: !production && !process.env.CI,
    timeout: 120 * 1000,
  },
});
