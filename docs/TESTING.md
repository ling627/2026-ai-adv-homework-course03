# 測試規範與指南

## 測試框架

| 工具 | 用途 |
|------|------|
| [Vitest](https://vitest.dev/) | 測試執行器（相容 Jest API） |
| [supertest](https://github.com/ladjs/supertest) | HTTP 請求測試（直接對 Express app 發請求，不啟動伺服器） |
| [Playwright](https://playwright.dev/) | E2E 測試，使用本機已安裝的 Google Chrome |

## 執行指令

```bash
# 執行 tests/ 下的 8 個測試檔（兩者相同，不含 Integration 與 E2E）
npm run test
npm run test:unit

# 訂單流程 Integration Test
npm run test:integration

# E2E Test（須先啟動 http://localhost:3001）
npm run test:e2e

# 更新 openapi.json 並產生 postman_collection.json
npm run postman

# 僅執行 Shipping 模組單元測試
npx vitest run tests/shipping.test.js
```

## 測試設定

| 設定檔 | 用途 |
|--------|------|
| `vitest.config.mjs` | 8 個既有測試檔；排除 `tests/integration/` 與 `tests/e2e/` |
| `vitest.integration.config.mjs` | 只執行 `tests/integration/` |
| `playwright.config.js` | E2E；測試已啟動的網站，不設定 `webServer`，不自動重試 |

### 資料庫隔離

兩份 Vitest 設定都透過 `test.env` 設定 `DB_PATH=':memory:'`、測試用 `JWT_SECRET` 與管理員帳號。`src/database.js` 讀取 `DB_PATH`，未設定時才使用 `database.sqlite`，因此 Vitest 測試不會寫入 `database.sqlite`。每個測試檔都有各自的記憶體資料庫，並重新建立種子資料。

## Integration Test

`tests/integration/orderFlow.test.js` 驗證登入 → 取得商品 → 加入購物車 → 建立訂單，並直接查詢資料庫確認訂單、品項、運費、總額、庫存與購物車。

- 每個測試自建會員與商品，並在 `afterEach` 清除。
- 預期運費寫死在測試中，不引用 `shipping.js`，才能發現費率被誤改；調整費率時須同步更新。
- 以 SQLite trigger 讓交易中途失敗，驗證全部還原。
- 若資料庫不是記憶體 SQLite，測試會直接中止。

## E2E Test

`tests/e2e/checkout-ecpay.spec.js` 從登入、下單，到綠界測試環境以「網路 ATM／台灣土地銀行」付款，返回後驗證「已付款」與 `status: paid`。成功截圖存於 `docs/screenshots/e2e-payment-success.png`。

> **注意**：E2E 使用執行中的網站與其 `database.sqlite`。每次執行會清空 admin 購物車、新增一筆訂單並扣 1 件庫存。

- 需要 Google Chrome 與可連線至綠界的網路；綠界測試環境改版或停機時會失敗。
- 網域不是綠界測試環境時會中止，避免在正式環境付款。
- 失敗截圖存於 `test-results/`（已列入 `.gitignore`）。

## GitHub Actions

`.github/workflows/test.yml` 在每次 push 與 pull request 時，以 Node.js 25 依序執行 `npm ci`、`npm run test:unit`、`npm run test:integration`。

- 測試所需的環境變數都在 Vitest 設定檔中，不需設定 GitHub Secrets。
- 不執行 E2E Test，也不啟動網站。
- Unit Test 失敗時，不會繼續執行 Integration Test。

## Postman Collection

`npm run postman` 執行 `scripts/generate-postman.js`，產生 `postman_collection.json`（請勿手動編輯）。

1. 匯入 Postman 後先執行「Auth／登入」，JWT 會自動存入 `token`。
2. 需登入的請求自動帶 Bearer Token；購物車另帶 `X-Session-Id`，`sessionId` 為空時自動產生。
3. 路徑中的 `id` 與 `productId` 需自行填入。以訪客身分操作購物車時，將該請求改為 No Auth。
4. 新增含 enum 的端點時，請在腳本的 `BODY_EXAMPLES` 或 `QUERY_EXAMPLES` 固定範例值，否則轉換器會隨機挑選。

## 測試檔案表

| 檔案 | 測試範圍 | 依賴 |
|------|----------|------|
| `tests/setup.js` | 輔助函式（非測試檔案） | — |
| `tests/auth.test.js` | 註冊、登入、重複 email、個人資料 | 無（首先執行，建立種子資料） |
| `tests/products.test.js` | 商品列表、分頁、詳情、404 | 依賴種子商品存在 |
| `tests/cart.test.js` | 加入購物車、查看、更新數量、刪除、訪客 vs 登入 | 依賴商品存在 + 使用者認證 |
| `tests/shipping.test.js` | Shipping 模組單元測試：基本運費、超商取貨、1,499 / 1,500 元門檻、附加費、無效輸入 | 無（純函式，不需資料庫） |
| `tests/orders.test.js` | 建立訂單、運費與含運總額、配送選項驗證、空購物車、認證要求、訂單列表、詳情 | 依賴種子商品存在 |
| `tests/shippingQuote.test.js` | 運費試算 API：運費與總額、參數驗證 | 無 |
| `tests/adminProducts.test.js` | 後台商品列表、新增、更新、刪除、權限檢查 | 依賴 admin 帳號 |
| `tests/adminOrders.test.js` | 後台訂單列表、詳情、狀態篩選 | admin 帳號（自行建立訂單） |
| `tests/integration/orderFlow.test.js` | 訂單完整流程、運費、失敗還原 | 無（自建資料） |
| `tests/e2e/checkout-ecpay.spec.js` | 下單與綠界付款 | 執行中的網站、綠界測試環境 |

## 執行順序與依賴關係

每個測試檔使用各自的記憶體資料庫，檔案之間不共用資料，執行順序不影響結果。各檔案需要的會員、購物車與訂單必須自行建立，只能依賴種子商品與 admin 帳號。

`fileParallelism: false` 讓檔案循序執行。同一檔案內的測試仍共用資料，可能有先後依賴。

建立訂單的測試請求必須包含 `shippingMethod`，否則回傳 400。

## 輔助函式說明

**檔案**：`tests/setup.js`

### `getAdminToken()`

```javascript
async function getAdminToken()
```

- **用途**：以種子管理員帳號（`admin@hexschool.com` / `12345678`）登入，回傳 JWT token
- **回傳**：`string`（JWT token）
- **使用場景**：所有需要 admin 權限的測試

### `registerUser(overrides?)`

```javascript
async function registerUser(overrides = {})
```

- **用途**：註冊新測試使用者並回傳認證資訊
- **參數**：
  - `overrides.email`：自訂 email（預設：`test-{timestamp}-{random}@example.com`）
  - `overrides.password`：自訂密碼（預設：`password123`）
  - `overrides.name`：自訂名稱（預設：`測試使用者`）
- **回傳**：`{ token: string, user: { id, email, name, role } }`
- **使用場景**：需要一般使用者 token 的測試

### 共用匯出

```javascript
module.exports = { app, request, getAdminToken, registerUser };
```

- `app`：Express 應用實例（從 `../app` 引入）
- `request`：supertest 函式（已綁定 app）

## 撰寫新測試的步驟

### 1. 建立測試檔案

在 `tests/` 下建立 `yourFeature.test.js`：

```javascript
const { app, request, getAdminToken, registerUser } = require('./setup');

describe('Your Feature', () => {
  let token;
  let adminToken;

  beforeAll(async () => {
    // 取得測試用 token
    const { token: userToken } = await registerUser();
    token = userToken;
    adminToken = await getAdminToken();
  });

  describe('GET /api/your-endpoint', () => {
    it('should return data successfully', async () => {
      const res = await request(app)
        .get('/api/your-endpoint')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toBeDefined();
      expect(res.body.error).toBeNull();
    });

    it('should return 401 without token', async () => {
      const res = await request(app)
        .get('/api/your-endpoint');

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('UNAUTHORIZED');
    });
  });
});
```

### 2. 登記測試檔案

將新檔案加入 `vitest.config.mjs` 的 `sequence.files` 陣列。`tests/integration/` 下的測試不需登記。

### 3. 測試模式

```javascript
// 測試成功案例
it('should create resource', async () => {
  const res = await request(app)
    .post('/api/resource')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'test', value: 123 });

  expect(res.status).toBe(201);
  expect(res.body.data.name).toBe('test');
});

// 測試驗證錯誤
it('should return 400 for missing fields', async () => {
  const res = await request(app)
    .post('/api/resource')
    .set('Authorization', `Bearer ${token}`)
    .send({});

  expect(res.status).toBe(400);
  expect(res.body.error).toBe('VALIDATION_ERROR');
});

// 測試權限
it('should return 403 for non-admin', async () => {
  const res = await request(app)
    .get('/api/admin/resource')
    .set('Authorization', `Bearer ${token}`);  // 一般使用者

  expect(res.status).toBe(403);
  expect(res.body.error).toBe('FORBIDDEN');
});

// 測試訪客模式（X-Session-Id）
it('should work with session ID', async () => {
  const sessionId = 'test-session-' + Date.now();
  const res = await request(app)
    .get('/api/cart')
    .set('X-Session-Id', sessionId);

  expect(res.status).toBe(200);
});
```

## 常見陷阱

### 1. 跨檔案依賴資料

測試檔之間不共用資料庫，不可假設其他檔案建立的會員、購物車或訂單存在。

### 2. 自訂 Vitest 設定時遺漏 DB_PATH

未設定 `DB_PATH` 時會寫入 `database.sqlite`。新增 Vitest 設定檔時務必設定 `DB_PATH: ':memory:'`。

### 3. bcrypt 速度

測試環境下 `NODE_ENV=test` 會將 bcrypt salt rounds 降至 1，加速密碼雜湊。若未設定 `NODE_ENV=test`，每次註冊/登入會使用 10 rounds，顯著拖慢測試速度。

> **注意**：seed admin 的 bcrypt rounds 取決於 `database.js` 首次執行時的 `NODE_ENV`。但 `authRoutes.js` 中的 `register` 端點固定使用 `bcrypt.hashSync(password, 10)`（寫死 10 rounds），不受 NODE_ENV 影響。

### 4. hookTimeout 設定

`hookTimeout: 10000`（10 秒）。若 `beforeAll` 中需要多次 HTTP 請求（如註冊 + 登入 + 加入購物車），應注意是否超時。

### 5. 資料清理

記憶體資料庫在測試檔結束後消失，不會累積資料。Integration Test 另外在每個測試後清除自建資料。

### 6. supertest 直接使用 app

測試透過 `request(app)` 直接對 Express 實例發送請求，不會啟動實際 HTTP 伺服器。這意味著：
- 不需要管理埠號衝突
- 不會觸發 `server.js` 中的 `app.listen()`
- `database.js` 在 `require('../app')` 時即初始化（建表 + 種子資料）
