const { calculateShipping, validateShippingOptions } = require('../src/utils/shipping');

const HOME = 'home_delivery';
const STORE = 'convenience_store';

describe('Shipping 模組', () => {
  describe('基本配送費用', () => {
    it('宅配收取基本運費 120 元', () => {
      expect(calculateShipping({ subtotal: 1000, shippingMethod: HOME })).toEqual({
        subtotal: 1000,
        shippingFee: 120,
        totalAmount: 1120,
      });
    });

    it('超商取貨收取 60 元', () => {
      expect(calculateShipping({ subtotal: 1000, shippingMethod: STORE })).toEqual({
        subtotal: 1000,
        shippingFee: 60,
        totalAmount: 1060,
      });
    });
  });

  describe('滿額免運門檻', () => {
    it('商品小計 1,499 元仍收宅配基本運費', () => {
      const result = calculateShipping({ subtotal: 1499, shippingMethod: HOME });
      expect(result.shippingFee).toBe(120);
      expect(result.totalAmount).toBe(1619);
    });

    it('商品小計 1,500 元免宅配基本運費', () => {
      const result = calculateShipping({ subtotal: 1500, shippingMethod: HOME });
      expect(result.shippingFee).toBe(0);
      expect(result.totalAmount).toBe(1500);
    });

    it('超商取貨不適用滿額免運', () => {
      const result = calculateShipping({ subtotal: 1500, shippingMethod: STORE });
      expect(result.shippingFee).toBe(60);
      expect(result.totalAmount).toBe(1560);
    });
  });

  describe('附加費', () => {
    // [情境, 小計, 配送方式, 偏遠, 急件, 預期運費, 預期總額]
    it.each([
      ['偏遠地區加收 200 元', 1000, HOME, true, false, 320, 1320],
      ['當日急件加收 250 元', 1000, HOME, false, true, 370, 1370],
      ['偏遠地區與急件同時成立', 1000, HOME, true, true, 570, 1570],
      ['超商取貨與多項附加費同時成立', 1000, STORE, true, true, 510, 1510],
      ['滿額免運仍收偏遠附加費', 1500, HOME, true, false, 200, 1700],
      ['滿額免運仍收急件附加費', 1500, HOME, false, true, 250, 1750],
      ['滿額免運仍收全部附加費', 1500, HOME, true, true, 450, 1950],
    ])('%s', (_name, subtotal, shippingMethod, isRemoteArea, isUrgent, shippingFee, totalAmount) => {
      expect(calculateShipping({ subtotal, shippingMethod, isRemoteArea, isUrgent })).toEqual({
        subtotal,
        shippingFee,
        totalAmount,
      });
    });
  });

  describe('輸入驗證', () => {
    it('有效的配送選項回傳 null', () => {
      expect(validateShippingOptions({ shippingMethod: HOME })).toBeNull();
      expect(validateShippingOptions({ shippingMethod: STORE, isRemoteArea: true, isUrgent: false })).toBeNull();
    });

    it.each([
      ['缺少配送方式', {}, '配送方式'],
      ['不支援的配送方式', { shippingMethod: 'drone' }, '配送方式'],
      ['isRemoteArea 不是布林值', { shippingMethod: HOME, isRemoteArea: 'true' }, 'isRemoteArea'],
      ['isUrgent 不是布林值', { shippingMethod: HOME, isUrgent: 1 }, 'isUrgent'],
    ])('%s時回傳錯誤訊息，且拒絕計算', (_name, options, expectedText) => {
      expect(validateShippingOptions(options)).toContain(expectedText);
      expect(() => calculateShipping({ subtotal: 1000, ...options })).toThrow(expectedText);
    });

    it.each([[-1], [99.5], ['1000'], [NaN], [undefined]])('商品小計為 %s 時拋出錯誤', (subtotal) => {
      expect(() => calculateShipping({ subtotal, shippingMethod: HOME })).toThrow('商品小計');
    });
  });
});
