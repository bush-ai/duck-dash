import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  // The scene is drawn on the processor here, so parallel tests starve each other.
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:4173/duck-dash/',
    browserName: 'chromium',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'npm run preview -- --host localhost --port 4173 --strictPort',
    url: 'http://localhost:4173/duck-dash/',
    reuseExistingServer: !process.env.CI,
  },
})
