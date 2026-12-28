import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.js';

export default defineConfig({
  ...base,
  testDir: './compat',
  outputDir: 'test-results-compat',
  reporter: [['list'], ['html', { outputFolder: 'playwright-compat-report', open: 'never' }],
    ['junit', { outputFile: 'test-results-compat/compat.xml' }]],
  projects: [
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
    { name: 'android-emulado', use: devices['Pixel 5'] },
    { name: 'ios-emulado', use: devices['iPhone 13'] }
  ]
});
