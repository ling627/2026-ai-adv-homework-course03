const { app, request } = require('./setup');

describe('Shipping Quote API', () => {
  const quote = (query) => request(app).get('/api/shipping/quote').query(query);

  it.each([
    ['宅配未滿額', { subtotal: 1499, shippingMethod: 'home_delivery' }, 120],
    ['宅配滿額', { subtotal: 1500, shippingMethod: 'home_delivery' }, 0],
    ['超商取貨滿額', { subtotal: 1500, shippingMethod: 'convenience_store' }, 60],
    ['字串 false 不收附加費', { subtotal: 1500, shippingMethod: 'home_delivery', isRemoteArea: 'false', isUrgent: 'false' }, 0],
    ['滿額仍收附加費', { subtotal: 1500, shippingMethod: 'home_delivery', isRemoteArea: 'true', isUrgent: 'true' }, 450],
  ])('%s：回傳正確運費與總額', async (_name, query, expectedFee) => {
    const res = await quote(query);

    expect(res.status).toBe(200);
    expect(res.body.error).toBeNull();
    expect(res.body.data).toEqual({
      subtotal: query.subtotal,
      shipping_fee: expectedFee,
      total_amount: query.subtotal + expectedFee,
    });
  });

  it.each([
    ['缺少商品小計', { shippingMethod: 'home_delivery' }],
    ['商品小計為負數', { subtotal: -1, shippingMethod: 'home_delivery' }],
    ['缺少配送方式', { subtotal: 1000 }],
    ['附加條件無效', { subtotal: 1000, shippingMethod: 'home_delivery', isUrgent: 'yes' }],
  ])('%s：回傳 400', async (_name, query) => {
    const res = await quote(query);

    expect(res.status).toBe(400);
    expect(res.body.data).toBeNull();
    expect(res.body.error).toBe('VALIDATION_ERROR');
  });
});
