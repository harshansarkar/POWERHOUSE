const { defineConfig } = require('@playwright/test')
module.exports = defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { headless: true, baseURL: 'http://localhost:5174' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }]
})