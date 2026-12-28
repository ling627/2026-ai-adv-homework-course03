const express = require('express');
const { validateShippingOptions, calculateShipping } = require('../utils/shipping');

const router = express.Router();

// Query string 只有字串；無法辨識的值原樣保留，交由 Shipping 模組驗證
function parseBoolean(value) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

/**
 * @openapi
 * /api/shipping/quote:
 *   get:
 *     summary: 試算運費
 *     description: 供前端顯示用；訂單實際金額於建立訂單時由後端重新計算。
 *     tags: [Shipping]
 *     parameters:
 *       - in: query
 *         name: subtotal
 *         required: true
 *         description: 商品小計（不含運費）
 *         schema:
 *           type: integer
 *           minimum: 0
 *       - in: query
 *         name: shippingMethod
 *         required: true
 *         description: home_delivery 為宅配，convenience_store 為超商取貨
 *         schema:
 *           type: string
 *           enum: [home_delivery, convenience_store]
 *       - in: query
 *         name: isRemoteArea
 *         description: 是否為偏遠地區
 *         schema:
 *           type: boolean
 *           default: false
 *       - in: query
 *         name: isUrgent
 *         description: 是否為當日急件
 *         schema:
 *           type: boolean
 *           default: false
 *     responses:
 *       200:
 *         description: 成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     subtotal:
 *                       type: integer
 *                     shipping_fee:
 *                       type: integer
 *                     total_amount:
 *                       type: integer
 *                 error:
 *                   type: string
 *                   nullable: true
 *                 message:
 *                   type: string
 *       400:
 *         description: 商品小計或配送選項無效
 */
router.get('/quote', (req, res) => {
  const { subtotal: rawSubtotal, shippingMethod } = req.query;
  const isRemoteArea = parseBoolean(req.query.isRemoteArea);
  const isUrgent = parseBoolean(req.query.isUrgent);

  const subtotal = /^\d+$/.test(rawSubtotal) ? Number(rawSubtotal) : NaN;
  const validationError = Number.isSafeInteger(subtotal)
    ? validateShippingOptions({ shippingMethod, isRemoteArea, isUrgent })
    : 'subtotal 為必填，且必須為非負整數';
  if (validationError) {
    return res.status(400).json({
      data: null,
      error: 'VALIDATION_ERROR',
      message: validationError
    });
  }

  const { shippingFee, totalAmount } = calculateShipping({
    subtotal, shippingMethod, isRemoteArea, isUrgent
  });

  res.json({
    data: { subtotal, shipping_fee: shippingFee, total_amount: totalAmount },
    error: null,
    message: '成功'
  });
});

module.exports = router;
