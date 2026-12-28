const { defineConfig } = require('@playwright/test');

// 直接測試已啟動的網站，刻意不設定 webServer
module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 180_000, // 綠界測試環境有多次跳轉，保留充裕時間
  expect: { timeout: 15_000 },
  workers: 1,
  retries: 0, // 每次執行都會建立真實訂單，不自動重跑
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3001',
    channel: 'chrome', // 使用本機已安裝的 Google Chrome
    locale: 'zh-TW',
    viewport: { width: 1280, height: 900 },
    actionTimeout: 15_000,
    navigationTimeout: 45_000,
    screenshot: 'only-on-failure',
  },
});
