# 更新日誌

所有重大變更皆記錄於此文件。格式參考 [Keep a Changelog](https://keepachangelog.com/)。

## [Unreleased]

### Added
- 新增 GitHub Actions（`.github/workflows/test.yml`）：push 與 pull request 時自動執行 Unit Test 與 Integration Test
- 新增訂單流程 Integration Test（`npm run test:integration`）：驗證寫入、運費、庫存與交易失敗還原
- 新增 Playwright E2E Test（`npm run test:e2e`）：從登入、下單到綠界測試環境付款
- 新增 Postman Collection 產生器（`npm run postman`），輸出 `postman_collection.json`
- 新增 `npm run test:unit` 指令
- 新增環境變數 `DB_PATH`：指定 SQLite 路徑，未設定時仍為 `database.sqlite`
- 新增 `src/utils/shipping.js` 配送費用模組：宅配 120 元（商品小計滿 1,500 元免收）、超商取貨 60 元、偏遠地區 +200 元、當日急件 +250 元
- 新增 `GET /api/shipping/quote` API：試算運費
- 訂單新增 `shipping_method`、`is_remote_area`、`is_urgent`、`shipping_fee` 欄位；既有訂單運費為 0，總額不變
- 結帳頁新增配送方式、偏遠地區與當日急件選項；前後台訂單明細顯示配送方式與運費
- 新增 `tests/shipping.test.js`、`tests/shippingQuote.test.js`，並於 `tests/orders.test.js` 補測運費
- 綠界 ECPay AIO 金流串接：結帳後導向綠界付款頁面完成真實付款流程
- 新增 `src/utils/ecpay.js` 工具模組：CheckMacValue 簽章產生/驗證、ECPay 專用 URL 編碼、QueryTradeInfo API 查詢
- 新增 `GET /ecpay/payment/:orderId` 頁面路由：產生自動送出的 ECPay 付款表單
- 新增 `POST /api/orders/:id/check-payment` API：透過 QueryTradeInfo API 主動查詢付款狀態（取代本地端無法接收的 Server Notify）
- 訂單新增 `merchant_trade_no` 欄位：對應綠界 MerchantTradeNo，由 order_no 去除連字號產生

### Changed
- Vitest 測試改用記憶體 SQLite，不再寫入 `database.sqlite`
- **不相容變更**：`POST /api/orders` 的 `shippingMethod` 為必填，缺少時回傳 400
- `POST /api/orders` 回應新增 `subtotal`、`shipping_fee`，`total_amount` 改為含運費
- 購物車、結帳、首頁與商品頁：原「滿 500 元免運、否則 150 元」改為新的配送規則
- 結帳頁面（checkout.js）：送出訂單後導向綠界付款頁面，不再直接跳轉訂單詳情
- 訂單詳情頁面（order-detail.ejs / order-detail.js）：原「付款成功/失敗」模擬按鈕改為「查詢付款狀態」與「前往付款」按鈕；從綠界導回時自動觸發付款狀態查詢

## [1.0.0] - 2026-04-12

### 新增
- 使用者註冊、登入、個人資料 API
- 商品列表與詳情 API（公開）
- 購物車 CRUD API（雙模式認證：JWT / X-Session-Id）
- 訂單建立、查詢、模擬付款 API
- 後台商品管理 API（CRUD）
- 後台訂單查詢 API（含狀態篩選）
- EJS 前台頁面（首頁、商品詳情、購物車、結帳、訂單）
- EJS 後台頁面（商品管理、訂單管理）
- SQLite 資料庫自動初始化與種子資料
- Vitest 測試套件（6 個測試檔案，循序執行）
- Swagger/OpenAPI 文件生成
- Tailwind CSS 樣式系統
- 專案文件結構建立
