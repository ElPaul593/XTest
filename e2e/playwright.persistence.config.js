import { randomUUID } from "node:crypto";
process.env.XTEST_RUN ||= randomUUID();
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/persistence',
  outputDir: 'test-results-persistence',
  timeout: 45000,
  workers: 1,
  expect: { timeout: 12000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { outputFolder: 'playwright-persistence-report', open: 'never' }], ['junit', { outputFile: 'test-results/persistence-results.xml' }]],
  use: {
    baseURL: 'http://127.0.0.1:5174',
    screenshot: 'only-on-failure',
    trace: 'on',
    video: 'on'
  },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: [
    {
      command: 'npm run test:e2e:server',
      cwd: '../backend',
      env: {
        NODE_ENV: 'test',
        XTEST_RUN: process.env.XTEST_RUN,
        PORT: '5001',
        HOST: '127.0.0.1',
        CORS_ORIGINS: 'http://127.0.0.1:5174'
      },
      url: 'http://127.0.0.1:5001/health',
      reuseExistingServer: false,
      timeout: 120000
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5174 --strictPort',
      cwd: '../frontend',
      env: {
        VITE_API_URL: '/api',
        VITE_SEAT_API_URL: 'http://127.0.0.1:5174/api/asientos',
        VITE_API_PROXY_TARGET: 'http://127.0.0.1:5001'
      },
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: false,
      timeout: 120000
    }
  ]
});
