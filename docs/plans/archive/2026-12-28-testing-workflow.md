# 2026-12-28 完整測試流程

## User Story
作為開發者，我希望有 Unit、Integration、E2E 測試與 Postman Collection，以便驗證從下單到綠界付款的完整流程。

## 已定決策（2026-12-28）
1. 測試資料庫：`src/database.js` 支援 `DB_PATH`，未設定時行為不變；測試一律用 `:memory:`，既有測試一併隔離。
2. `test:unit`：執行現有全部 8 個測試檔。
3. Postman：用 `openapi-to-postmanv2` 轉換，再以小腳本補變數與登入腳本。
4. E2E 開始前清空 admin 購物車。
5. 同意安裝 `@playwright/test` 與 `openapi-to-postmanv2`（開發套件）；瀏覽器沿用本機 Google Chrome。

## 步驟（每步完成後回報結果，經您同意再往下）
1. 在 `docs/plans/` 建立計畫紀錄，並記下 `database.sqlite` 目前的資料筆數，供事後比對。
2. **資料庫隔離**：依決策 1 修改 `src/database.js` 與 `vitest.config.js`；測試用 JWT 密鑰為假值，不動 `.env`。
3. **Integration**：新增 `vitest.integration.config.js` 與 `tests/integration/orderFlow.test.js`，每個測試自建並清除會員、商品、購物車與訂單。
   - 成功流程：驗證狀態碼、回應格式、訂單、品項、運費、總額、庫存與購物車清空；涵蓋宅配、滿 1,500 免運、超商及附加費。
   - 失敗流程：庫存不足、缺配送方式、空購物車；另以測試專用 SQLite trigger 讓交易中途失敗，確認訂單、庫存、購物車全部還原。
4. **E2E**：新增 `playwright.config.js`（不設 `webServer`）與 `tests/e2e/checkout-ecpay.spec.js`，照您列的 15 步執行。
   - 付款前確認網址是 `payment-stage.ecpay.com.tw`，否則立即中止，避免誤入正式環境。
   - 綠界與土地銀行頁面的選擇器，需實際開啟頁面後才能確定。
   - 返回商店後若綠界尚未更新，會重按「查詢付款狀態」；最後驗證畫面「已付款」與 API `status` 為 `paid`。
   - 成功截圖存為 `docs/screenshots/e2e-payment-success.png`。
5. **Postman**：新增 `scripts/generate-postman.js`；`npm run postman` 會先更新 `openapi.json`，再輸出 `postman_collection.json`。
   - 含 `baseUrl`、`token`、`sessionId`；登入成功自動存 token，需登入的 API 用 Bearer，購物車另帶 `X-Session-Id`。
6. **指令與文件**：在 `package.json` 補齊四個指令，Vitest 排除 E2E 檔；更新 `docs/TESTING.md`、`FEATURES.md`、`CHANGELOG.md`，再將計畫歸檔。

## 驗收
- 四個指令與原有 `npm run test` 逐一實跑通過；Collection 通過 JSON 解析與變數、認證檢查。
- 跑完 unit、integration 與 `npm run test` 後，`database.sqlite` 筆數與步驟 1 相同（期間請勿操作網站）。

## 風險
- E2E 使用已啟動的網站，**每次都會在原 `database.sqlite` 留下一筆真實訂單並扣庫存**；「不得修改」只能適用於 Integration。
- E2E 依賴綠界測試環境，對方改版或停機時會失敗；不會改用模擬付款 API 充當成功。

## 基準資料筆數（步驟 1，測試前）
- users：14
- products：8
- cart_items：4
- orders：7
- order_items：8
- 商品庫存合計：329

## 驗收結果（2026-12-28）
- [x] `npm run test`、`npm run test:unit`：8 檔 70 項通過
- [x] `npm run test:integration`：13 項通過
- [x] `npm run test:e2e`：1 項通過，截圖存於 `docs/screenshots/e2e-payment-success.png`
- [x] `npm run postman`：產生 21 個請求，JSON 有效；以腳本模擬送出皆回 200／201，未在 Postman 軟體中實際匯入
- [x] 執行 unit、integration、`npm run test` 與 postman 前後，`database.sqlite` 筆數與庫存不變
- E2E 探查 1 次、成功執行 2 次，共新增 3 筆已付款訂單，庫存合計由 329 減為 326
