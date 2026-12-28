const SHIPPING_METHODS = Object.freeze({
  HOME_DELIVERY: 'home_delivery',
  CONVENIENCE_STORE: 'convenience_store',
});

const SHIPPING_RATES = Object.freeze({
  HOME_DELIVERY_FEE: 120,
  CONVENIENCE_STORE_FEE: 60,
  FREE_SHIPPING_THRESHOLD: 1500,
  REMOTE_AREA_SURCHARGE: 200,
  URGENT_SURCHARGE: 250,
});

/**
 * 驗證配送選項，回傳錯誤訊息；通過時回傳 null。
 */
function validateShippingOptions({ shippingMethod, isRemoteArea = false, isUrgent = false } = {}) {
  if (!Object.values(SHIPPING_METHODS).includes(shippingMethod)) {
    return '配送方式為必填，且必須為 home_delivery 或 convenience_store';
  }
  if (typeof isRemoteArea !== 'boolean') return 'isRemoteArea 必須為布林值';
  if (typeof isUrgent !== 'boolean') return 'isUrgent 必須為布林值';
  return null;
}

function getMethodFee(subtotal, shippingMethod) {
  // 超商取貨不屬於基本運費，不適用滿額免運
  if (shippingMethod === SHIPPING_METHODS.CONVENIENCE_STORE) {
    return SHIPPING_RATES.CONVENIENCE_STORE_FEE;
  }
  return subtotal >= SHIPPING_RATES.FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_RATES.HOME_DELIVERY_FEE;
}

/**
 * 計算運費與訂單總額。滿額僅免宅配基本運費，附加費照收。
 * 輸入無效時拋出錯誤，避免以錯誤金額成立訂單。
 */
function calculateShipping({ subtotal, shippingMethod, isRemoteArea = false, isUrgent = false } = {}) {
  if (!Number.isSafeInteger(subtotal) || subtotal < 0) {
    throw new TypeError('商品小計必須為非負整數');
  }
  const optionsError = validateShippingOptions({ shippingMethod, isRemoteArea, isUrgent });
  if (optionsError) throw new TypeError(optionsError);

  const shippingFee =
    getMethodFee(subtotal, shippingMethod) +
    (isRemoteArea ? SHIPPING_RATES.REMOTE_AREA_SURCHARGE : 0) +
    (isUrgent ? SHIPPING_RATES.URGENT_SURCHARGE : 0);

  return { subtotal, shippingFee, totalAmount: subtotal + shippingFee };
}

module.exports = {
  SHIPPING_METHODS,
  SHIPPING_RATES,
  validateShippingOptions,
  calculateShipping,
};
