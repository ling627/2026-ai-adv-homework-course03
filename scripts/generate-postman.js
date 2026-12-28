// 將 openapi.json 轉換為可直接匯入 Postman 的 postman_collection.json
const fs = require('fs');
const path = require('path');
const converter = require('openapi-to-postmanv2');

const ROOT = path.join(__dirname, '..');
const OPENAPI_PATH = path.join(ROOT, 'openapi.json');
const OUTPUT_PATH = path.join(ROOT, 'postman_collection.json');

const VARIABLES = [
  { key: 'baseUrl', value: 'http://localhost:3001', type: 'string' },
  { key: 'token', value: '', type: 'string' },
  { key: 'sessionId', value: '', type: 'string' },
];

// 轉換器只會產生 "<string>" 之類的佔位值，常用請求在此提供可直接送出的範例
const BODY_EXAMPLES = {
  'POST /api/auth/login': { email: 'admin@hexschool.com', password: '12345678' },
  'POST /api/auth/register': { email: 'user@example.com', password: 'password123', name: '測試使用者' },
  'POST /api/admin/products': {
    name: '測試花束', price: 500, stock: 10, description: '商品描述', image_url: '',
  },
  'PUT /api/admin/products/:id': { name: '測試花束', price: 500, stock: 10 },
  'PATCH /api/cart/:itemId': { quantity: 2 },
  'POST /api/orders': {
    recipientName: '測試收件人',
    recipientEmail: 'user@example.com',
    recipientAddress: '台北市測試路 1 號',
    shippingMethod: 'home_delivery',
    isRemoteArea: false,
    isUrgent: false,
  },
  'PATCH /api/orders/:id/pay': { action: 'success' },
};
// 轉換器會隨機挑選 enum 值，在此固定；status 為選填篩選，預設停用
const QUERY_EXAMPLES = {
  'GET /api/shipping/quote': { subtotal: { value: '1000' }, shippingMethod: { value: 'home_delivery' } },
  'GET /api/admin/orders': { status: { value: 'pending', disabled: true } },
};

const LOGIN_KEY = 'POST /api/auth/login';

const event = (listen, exec) => ({ listen, script: { type: 'text/javascript', exec } });

const SAVE_TOKEN_EVENT = event('test', [
  "pm.test('登入成功', () => pm.response.to.have.status(200));",
  'if (pm.response.code === 200) {',
  "  pm.collectionVariables.set('token', pm.response.json().data.token);",
  '}',
]);

const ENSURE_SESSION_EVENT = event('prerequest', [
  "if (!pm.collectionVariables.get('sessionId')) {",
  "  pm.collectionVariables.set('sessionId', pm.variables.replaceIn('{{$guid}}'));",
  '}',
]);

const requestKey = ({ method, url }) => `${method} /${url.path.join('/')}`;

function flattenRequests(items) {
  return items.flatMap((item) => (item.item ? flattenRequests(item.item) : [item]));
}

// openapi 的 {id} 對應 Postman 的 :id
function collectSecurity(spec) {
  const result = new Map();
  for (const [route, operations] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(operations)) {
      const key = `${method.toUpperCase()} ${route.replace(/\{(\w+)\}/g, ':$1')}`;
      const schemes = (operation.security || spec.security || []).flatMap(Object.keys);
      result.set(key, new Set(schemes));
    }
  }
  return result;
}

// 移除隨機產生的 id 與只含佔位值的範例回應，讓輸出可重現
function removeGeneratedContent(items) {
  for (const item of items) {
    delete item.id;
    if (item.response) item.response = [];
    if (item.item) removeGeneratedContent(item.item);
  }
}

function customizeRequest(item, security) {
  const { request } = item;
  const key = requestKey(request);
  const schemes = security.get(key);
  if (!schemes) throw new Error(`OpenAPI 找不到對應端點：${key}`);

  request.auth = schemes.has('bearerAuth')
    ? { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] }
    : { type: 'noauth' };

  if (schemes.has('sessionId')) {
    request.header = [...(request.header || []), { key: 'X-Session-Id', value: '{{sessionId}}' }];
  }
  if (BODY_EXAMPLES[key]) request.body.raw = JSON.stringify(BODY_EXAMPLES[key], null, 2);
  for (const param of request.url.query || []) {
    Object.assign(param, QUERY_EXAMPLES[key]?.[param.key]);
  }
  if (key === LOGIN_KEY) item.event = [SAVE_TOKEN_EVENT];
  return key;
}

function convert(openapiText) {
  return new Promise((resolve, reject) => {
    converter.convertV2(
      { type: 'string', data: openapiText },
      { folderStrategy: 'Tags', requestParametersResolution: 'Example' },
      (err, result) => {
        if (err) return reject(err);
        if (!result.result) return reject(new Error(result.reason));
        // 轉成純 JSON 物件，去除轉換器的內部類別
        resolve(JSON.parse(JSON.stringify(result.output[0].data)));
      }
    );
  });
}

async function main() {
  const openapiText = fs.readFileSync(OPENAPI_PATH, 'utf8');
  const security = collectSecurity(JSON.parse(openapiText));
  const collection = await convert(openapiText);

  removeGeneratedContent(collection.item);
  delete collection.info._postman_id;

  const keys = flattenRequests(collection.item).map((item) => customizeRequest(item, security));
  const missing = [...security.keys()].filter((key) => !keys.includes(key));
  if (missing.length > 0) throw new Error(`Collection 缺少端點：${missing.join(', ')}`);

  collection.info.description =
    '花卉電商網站 REST API。請先執行 Auth／登入，JWT 會自動存入 token。' +
    '若要以訪客身分操作購物車，請將該請求的 Authorization 改為 No Auth，改用 X-Session-Id。';
  collection.variable = VARIABLES;
  collection.event = [ENSURE_SESSION_EVENT];

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(collection, null, 2) + '\n');
  console.log(`postman_collection.json generated successfully（${keys.length} 個請求）`);
}

main().catch((err) => {
  console.error('Postman Collection 產生失敗：', err.message);
  process.exit(1);
});
