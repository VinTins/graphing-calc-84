import { defineConfig } from '@playwright/test'

const origin = 'http://127.0.0.1:4184'

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.browser.ts',
  workers: 1,
  use: {
    baseURL: origin,
    channel: process.env.CALC_BROWSER_CHANNEL || undefined,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  },
  webServer: {
    command: 'node e2e/server.mjs',
    url: origin + '/graphing-calc-84/',
  },
})
