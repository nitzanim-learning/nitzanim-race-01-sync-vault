import { defineConfig } from '@playwright/test';
const live = process.env.STATION_LIVE;
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: live || 'http://127.0.0.1:4173/nitzanim-race-01-sync-vault/', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium-375', use: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } },
    { name: 'chromium-1440', use: { viewport: { width: 1440, height: 1000 } } },
  ],
  ...(live ? {} : { webServer: { command: 'npm run build && npm run serve', url: 'http://127.0.0.1:4173/nitzanim-race-01-sync-vault/', reuseExistingServer: !process.env.CI } }),
});
