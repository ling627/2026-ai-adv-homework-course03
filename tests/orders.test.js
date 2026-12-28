const { app, request, registerUser } = require('./setup');

describe('Orders API', () => {
  let userToken;
  let productId;
  let orderId;

  beforeAll(async () => {
    // Register a user for order tests
    const { token } = await registerUser();
    userToken = token;

    // Get a product id
    const prodRes = await request(app).get('/api/products');
    productId = prodRes.body.data.products[0].id;

    // Add product to cart
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ productId, quantity: 1 });
  });

  it('should create an order from cart', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        recipientName: '測試收件人',
        recipientEmail: 'recipient@example.com',
        recipientAddress: '台北市測試路 123 號',
        shippingMethod: 'home_delivery',
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body).toHaveProperty('message');
    expect(res.body.data).toHaveProperty('id');
    expect(res.body.data).toHaveProperty('order_no');
    expect(res.body.data).toHaveProperty('total_amount');
    expect(res.body.data).toHaveProperty('status', 'pending');
    expect(res.body.data).toHaveProperty('items');
    expect(Array.isArray(res.body.data.items)).toBe(true);

    orderId = res.body.data.id;
  });

  it('should fail to create order with empty cart', async () => {
    // The cart was already cleared by the previous order
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        recipientName: '測試收件人',
        recipientEmail: 'recipient@example.com',
        recipientAddress: '台北市測試路 123 號',
        shippingMethod: 'home_delivery',
      });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body).toHaveProperty('error');
  });

  it('should fail to create order without auth', async () => {
    const res = await request(app)
      .post('/api/orders')
      .send({
        recipientName: '測試收件人',
        recipientEmail: 'recipient@example.com',
        recipientAddress: '台北市測試路 123 號',
        shippingMethod: 'home_delivery',
      });

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).not.toBeNull();
  });

  it('should get order list', async () => {
    const res = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data).toHaveProperty('orders');
    expect(Array.isArray(res.body.data.orders)).toBe(true);
    expect(res.body.data.orders.length).toBeGreaterThan(0);
  });

  it('should get order detail', async () => {
    const res = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data).toHaveProperty('id', orderId);
    expect(res.body.data).toHaveProperty('order_no');
    expect(res.body.data).toHaveProperty('items');
    expect(Array.isArray(res.body.data.items)).toBe(true);
  });

  it('should return 404 for non-existent order', async () => {
    const res = await request(app)
      .get('/api/orders/non-existent-order-id')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body).toHaveProperty('error');
  });

  describe('配送費用', () => {
    const FREE_SHIPPING_THRESHOLD = 1500;
    let token;
    let product;
    let thresholdQuantity;

    const addToCart = (quantity) =>
      request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${token}`)
        .send({ productId: product.id, quantity });

    const createOrder = (shipping) =>
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          recipientName: '測試收件人',
          recipientEmail: 'recipient@example.com',
          recipientAddress: '台北市測試路 123 號',
          ...shipping,
        });

    beforeAll(async () => {
      const res = await request(app).get('/api/products?limit=100');
      product = res.body.data.products.find((p) => {
        const quantity = Math.ceil(FREE_SHIPPING_THRESHOLD / p.price);
        return p.price < FREE_SHIPPING_THRESHOLD && p.stock > quantity * 3;
      });
      expect(product).toBeDefined();
      thresholdQuantity = Math.ceil(FREE_SHIPPING_THRESHOLD / product.price);
    });

    // 每個案例使用新帳號，確保購物車互不影響
    beforeEach(async () => {
      ({ token } = await registerUser());
    });

    // [情境, 是否滿額, 配送選項, 預期運費]
    it.each([
      ['未滿額宅配收 120 元', false, { shippingMethod: 'home_delivery' }, 120],
      ['滿額宅配免基本運費', true, { shippingMethod: 'home_delivery' }, 0],
      ['滿額超商取貨仍收 60 元', true, { shippingMethod: 'convenience_store' }, 60],
      [
        '滿額宅配仍收偏遠與急件附加費',
        true,
        { shippingMethod: 'home_delivery', isRemoteArea: true, isUrgent: true },
        450,
      ],
    ])('%s，且總額含運費', async (_name, reachesThreshold, shipping, expectedFee) => {
      const quantity = reachesThreshold ? thresholdQuantity : 1;
      const expectedSubtotal = product.price * quantity;
      await addToCart(quantity);

      const res = await createOrder(shipping);

      expect(res.status).toBe(201);
      expect(res.body.data.subtotal).toBe(expectedSubtotal);
      expect(res.body.data.shipping_fee).toBe(expectedFee);
      expect(res.body.data.total_amount).toBe(expectedSubtotal + expectedFee);

      const detail = await request(app)
        .get(`/api/orders/${res.body.data.id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(detail.body.data).toMatchObject({
        shipping_method: shipping.shippingMethod,
        is_remote_area: shipping.isRemoteArea ? 1 : 0,
        is_urgent: shipping.isUrgent ? 1 : 0,
        shipping_fee: expectedFee,
        total_amount: expectedSubtotal + expectedFee,
      });
    });

    it.each([
      ['缺少配送方式', {}],
      ['配送方式無效', { shippingMethod: 'drone' }],
      ['附加條件不是布林值', { shippingMethod: 'home_delivery', isUrgent: 'true' }],
    ])('%s時回傳 400，且保留購物車', async (_name, shipping) => {
      await addToCart(1);

      const res = await createOrder(shipping);

      expect(res.status).toBe(400);
      expect(res.body.data).toBeNull();
      expect(res.body.error).toBe('VALIDATION_ERROR');

      const cart = await request(app)
        .get('/api/cart')
        .set('Authorization', `Bearer ${token}`);
      expect(cart.body.data.items).toHaveLength(1);
    });
  });
});
