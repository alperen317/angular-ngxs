const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.cjs',
  use: { browserName: 'chromium', trace: 'retain-on-failure' },
});
