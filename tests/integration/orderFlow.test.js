const { randomUUID } = require('crypto');
const { app, request, registerUser } = require('../setup');
const db = require('../../src/database');

const RECIPIENT = {
  recipientName: '整合測試收件人',
  recipientEmail: 'integration@example.com',
  recipientAddress: '台北市測試路 1 號',
};

describe('訂單流程 Integration', () => {
  let token;
  let userId;
  let productIds;

  const auth = (req) => req.set('Authorization', `Bearer ${token}`);

  function createProduct({ name = '測試花束', price = 500, stock = 10 } = {}) {
    const id = randomUUID();
    db.prepare(
      'INSERT INTO products (id, name, description, price, stock) VALUES (?, ?, ?, ?, ?)'
    ).run(id, name, '整合測試商品', price, stock);
    productIds.push(id);
    return id;
  }

  async function addToCart(productId, quantity) {
    const res = await auth(request(app).post('/api/cart')).send({ productId, quantity });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ error: null, message: expect.any(String) });
  }

  const placeOrder = (options) =>
    auth(request(app).post('/api/orders')).send({ ...RECIPIENT, ...options });

  const getStock = (id) => db.prepare('SELECT stock FROM products WHERE id = ?').get(id).stock;
  const getOrders = () => db.prepare('SELECT * FROM orders WHERE user_id = ?').all(userId);
  const getCart = () =>
    db.prepare('SELECT product_id, quantity FROM cart_items WHERE user_id = ?').all(userId);
  const countOrderItems = () => db.prepare('SELECT COUNT(*) AS n FROM order_items').get().n;

  function expectError(res, status, error) {
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ data: null, error, message: expect.any(String) });
  }

  beforeAll(() => {
    // 安全防線：不是記憶體資料庫就不執行任何測試
    if (!db.memory) throw new Error('Integration Test 必須使用記憶體 SQLite，請確認 DB_PATH');
  });

  beforeEach(async () => {
    productIds = [];
    const registered = await registerUser();
    token = registered.token;
    userId = registered.user.id;
  });

  afterEach(() => {
    db.exec('DROP TRIGGER IF EXISTS test_fail_order');
    db.prepare(
      'DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id = ?)'
    ).run(userId);
    db.prepare('DELETE FROM orders WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
    for (const id of productIds) db.prepare('DELETE FROM products WHERE id = ?').run(id);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  });

  describe('建立成功', () => {
    it('登入 → 取得商品 → 加入購物車 → 建立訂單，資料完整寫入', async () => {
      const roseId = createProduct({ name: '測試玫瑰', price: 300, stock: 10 });
      const lilyId = createProduct({ name: '測試百合', price: 450, stock: 5 });

      // 1. 登入
      const { email } = db.prepare('SELECT email FROM users WHERE id = ?').get(userId);
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'password123' });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body).toMatchObject({ error: null, message: expect.any(String) });
      token = loginRes.body.data.token;

      // 2. 取得商品
      const productRes = await request(app).get(`/api/products/${roseId}`);
      expect(productRes.status).toBe(200);
      expect(productRes.body.error).toBeNull();
      expect(productRes.body.data).toMatchObject({
        id: roseId, name: '測試玫瑰', price: 300, stock: 10,
      });

      // 3. 加入購物車
      await addToCart(roseId, 2);
      await addToCart(lilyId, 1);
      expect(getCart()).toHaveLength(2);

      // 4. 建立訂單：小計 1050 + 宅配 120
      const res = await placeOrder({ shippingMethod: 'home_delivery' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        data: { subtotal: 1050, shipping_fee: 120, total_amount: 1170, status: 'pending' },
        error: null,
        message: expect.any(String),
      });
      expect(res.body.data.items).toHaveLength(2);

      // 5. 訂單與品項寫入
      const orders = getOrders();
      expect(orders).toHaveLength(1);
      expect(orders[0]).toMatchObject({
        id: res.body.data.id,
        order_no: res.body.data.order_no,
        recipient_name: RECIPIENT.recipientName,
        recipient_email: RECIPIENT.recipientEmail,
        recipient_address: RECIPIENT.recipientAddress,
        shipping_method: 'home_delivery',
        is_remote_area: 0,
        is_urgent: 0,
        shipping_fee: 120,
        total_amount: 1170,
        status: 'pending',
      });

      const items = db.prepare(
        `SELECT product_id, product_name, product_price, quantity
         FROM order_items WHERE order_id = ? ORDER BY product_price`
      ).all(orders[0].id);
      expect(items).toEqual([
        { product_id: roseId, product_name: '測試玫瑰', product_price: 300, quantity: 2 },
        { product_id: lilyId, product_name: '測試百合', product_price: 450, quantity: 1 },
      ]);

      // 庫存扣除
      expect(getStock(roseId)).toBe(8);
      expect(getStock(lilyId)).toBe(4);

      // 購物車清空（資料庫與 API）
      expect(getCart()).toEqual([]);
      const cartRes = await auth(request(app).get('/api/cart'));
      expect(cartRes.status).toBe(200);
      expect(cartRes.body.data.items).toEqual([]);

      // 訂單詳情 API 與寫入結果一致
      const detailRes = await auth(request(app).get(`/api/orders/${orders[0].id}`));
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data).toMatchObject({ total_amount: 1170, shipping_fee: 120 });
      expect(detailRes.body.data.items).toHaveLength(2);
    });

    // 預期金額刻意寫死，不引用 shipping 模組，才能抓出費率被誤改
    it.each([
      ['宅配未滿 1,500', 1499, { shippingMethod: 'home_delivery' }, 120],
      ['宅配滿 1,500 免運', 1500, { shippingMethod: 'home_delivery' }, 0],
      ['超商取貨', 1000, { shippingMethod: 'convenience_store' }, 60],
      ['超商取貨滿額仍收費', 1500, { shippingMethod: 'convenience_store' }, 60],
      ['宅配＋偏遠地區', 1000, { shippingMethod: 'home_delivery', isRemoteArea: true }, 320],
      ['宅配＋當日急件', 1000, { shippingMethod: 'home_delivery', isUrgent: true }, 370],
      [
        '免運仍收兩項附加費', 1500,
        { shippingMethod: 'home_delivery', isRemoteArea: true, isUrgent: true }, 450,
      ],
    ])('運費與總額：%s', async (_label, price, options, fee) => {
      await addToCart(createProduct({ price }), 1);

      const res = await placeOrder(options);

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        subtotal: price, shipping_fee: fee, total_amount: price + fee,
      });
      expect(getOrders()[0]).toMatchObject({
        shipping_method: options.shippingMethod,
        is_remote_area: options.isRemoteArea ? 1 : 0,
        is_urgent: options.isUrgent ? 1 : 0,
        shipping_fee: fee,
        total_amount: price + fee,
      });
    });
  });

  describe('建立失敗', () => {
    it('購物車為空時不建立訂單', async () => {
      const res = await placeOrder({ shippingMethod: 'home_delivery' });
      expectError(res, 400, 'CART_EMPTY');
      expect(getOrders()).toEqual([]);
    });

    it('缺少配送方式時，訂單、庫存、購物車皆不變', async () => {
      const id = createProduct({ stock: 10 });
      await addToCart(id, 2);

      const res = await placeOrder({});

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(getOrders()).toEqual([]);
      expect(getStock(id)).toBe(10);
      expect(getCart()).toEqual([{ product_id: id, quantity: 2 }]);
    });

    it('其中一項庫存不足時，所有商品皆不扣庫存', async () => {
      const enoughId = createProduct({ name: '庫存足夠', stock: 10 });
      const shortId = createProduct({ name: '庫存不足', stock: 3 });
      await addToCart(enoughId, 2);
      await addToCart(shortId, 3);
      // 加入購物車後，庫存被其他訂單買走
      db.prepare('UPDATE products SET stock = 1 WHERE id = ?').run(shortId);
      const itemsBefore = countOrderItems();

      const res = await placeOrder({ shippingMethod: 'home_delivery' });

      expectError(res, 400, 'STOCK_INSUFFICIENT');
      expect(res.body.message).toContain('庫存不足');
      expect(getOrders()).toEqual([]);
      expect(countOrderItems()).toBe(itemsBefore);
      expect(getStock(enoughId)).toBe(10);
      expect(getStock(shortId)).toBe(1);
      expect(getCart()).toHaveLength(2);
    });

    // 以 trigger 讓交易在不同階段失敗，驗證先前的寫入全部還原
    it.each([
      ['寫入第二個品項時', (id) => `BEFORE INSERT ON order_items WHEN NEW.product_id = '${id}'`],
      ['清空購物車時', (id) => `BEFORE DELETE ON cart_items WHEN OLD.product_id = '${id}'`],
    ])('交易在%s失敗，全部還原', async (_label, triggerOn) => {
      const firstId = createProduct({ name: '第一項', stock: 10 });
      const secondId = createProduct({ name: '第二項', stock: 10 });
      await addToCart(firstId, 2);
      await addToCart(secondId, 3);
      const itemsBefore = countOrderItems();
      db.exec(
        `CREATE TRIGGER test_fail_order ${triggerOn(secondId)}
         BEGIN SELECT RAISE(ABORT, 'test: forced failure'); END`
      );
      const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

      const res = await placeOrder({ shippingMethod: 'home_delivery' });

      // 確認失敗來自 trigger，而非其他錯誤
      expect(errorLog).toHaveBeenCalledWith('Unhandled error:', 'test: forced failure');
      errorLog.mockRestore();
      expectError(res, 500, 'INTERNAL_ERROR');
      expect(getOrders()).toEqual([]);
      expect(countOrderItems()).toBe(itemsBefore);
      expect(getStock(firstId)).toBe(10);
      expect(getStock(secondId)).toBe(10);
      expect(getCart()).toHaveLength(2);
    });
  });
});
