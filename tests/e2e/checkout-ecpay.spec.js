const { test, expect } = require('@playwright/test');

const ADMIN = { email: 'admin@hexschool.com', password: '12345678' };
const RECIPIENT = {
  name: 'E2E 測試收件人',
  email: 'e2e@example.com',
  address: '台北市中正區測試路 1 號',
};
const SCREENSHOT_PATH = 'docs/screenshots/e2e-payment-success.png';

// 綠界測試環境網域；不符即中止，避免在正式環境付款
const ECPAY_CASHIER_HOST = 'payment-stage.ecpay.com.tw';
const ECPAY_BANK_HOST = 'pay-stage.ecpay.com.tw';

const hostOf = (page) => new URL(page.url()).host;

test('登入、下單、綠界網路 ATM 付款，返回後訂單為已付款', async ({ page }) => {
  let api;
  let product;
  let orderId;
  let merchantTradeNo;
  let expectedTotal;

  await test.step('登入花卉電商', async () => {
    await page.goto('/login');
    await page.getByPlaceholder('請輸入 Email').fill(ADMIN.email);
    await page.getByPlaceholder('請輸入密碼').fill(ADMIN.password);
    await page.locator('form').getByRole('button', { name: '登入', exact: true }).click();
    await page.waitForURL('/');

    const token = await page.evaluate(() => localStorage.getItem('flower_token'));
    expect(token).toBeTruthy();
    api = async (method, path) => {
      const res = await page.request.fetch(path, {
        method,
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(res.ok(), `${method} ${path} 應成功`).toBe(true);
      return (await res.json()).data;
    };
  });

  await test.step('清空購物車，避免前次殘留品項影響結果', async () => {
    const { items } = await api('GET', '/api/cart');
    for (const item of items) await api('DELETE', `/api/cart/${item.id}`);
  });

  await test.step('選擇商品並加入購物車', async () => {
    const { products } = await api('GET', '/api/products');
    product = products.find((p) => p.stock > 0);
    expect(product, '至少需有一項有庫存的商品').toBeTruthy();

    await page.locator('#products').getByRole('heading', { name: product.name, exact: true }).click();
    await page.waitForURL(`**/products/${product.id}`);
    await page.getByRole('button', { name: '加入購物車' }).click();
    await expect(page.getByText('已加入購物車')).toBeVisible();
  });

  await test.step('進入結帳頁面', async () => {
    await page.goto('/cart');
    await expect(page.getByText(product.name)).toBeVisible();
    await page.getByRole('button', { name: '前往結帳' }).click();
    await page.waitForURL('/checkout');
  });

  await test.step('填寫配送方式與結帳資料', async () => {
    await page.getByPlaceholder('請輸入收件人姓名').fill(RECIPIENT.name);
    await page.getByPlaceholder('請輸入 Email').fill(RECIPIENT.email);
    await page.getByRole('radio', { name: '宅配' }).check();
    await page.getByPlaceholder('請輸入收件地址').fill(RECIPIENT.address);

    expectedTotal = product.price + (product.price >= 1500 ? 0 : 120);
    await expect(page.getByText('總計', { exact: true }).locator('..')).toContainText(
      `NT$ ${expectedTotal.toLocaleString('en-US')}`
    );
  });

  await test.step('建立訂單並前往綠界測試環境', async () => {
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/orders'
      ),
      page.getByRole('button', { name: '確認送出訂單' }).click(),
    ]);
    expect(response.status()).toBe(201);

    await page.waitForURL(/ecpay\.com\.tw\/Cashier\/AioCheckOut/);
    expect(hostOf(page), '必須是綠界測試環境').toBe(ECPAY_CASHIER_HOST);

    const { orders } = await api('GET', '/api/orders');
    const { items } = await api('GET', '/api/cart');
    expect(items, '建立訂單後購物車應清空').toEqual([]);

    // 以綠界頁面顯示的編號找出本次訂單
    merchantTradeNo = (await page.locator('body').innerText()).match(/ORD\d{8}[0-9A-F]{5}/)?.[0];
    const order = orders.find((o) => o.order_no.replace(/-/g, '') === merchantTradeNo);
    expect(order, '綠界頁面的訂單編號應存在於商店').toBeTruthy();
    expect(order).toMatchObject({ status: 'pending', total_amount: expectedTotal });
    orderId = order.id;

    const { stock } = await api('GET', `/api/products/${product.id}`);
    expect(stock, '庫存應扣除 1').toBe(product.stock - 1);
  });

  await test.step('選擇網路 ATM、台灣土地銀行，前往付款', async () => {
    await page.getByRole('listitem').filter({ hasText: '網路ATM' }).click();
    await page.locator('#selWebATMBank').selectOption({ label: '台灣土地銀行' });
    await page.locator('#WebATMPaySubmit').click();
  });

  await test.step('關閉提示視窗', async () => {
    await page.getByRole('button', { name: '關閉', exact: true }).click();
  });

  await test.step('在土地銀行測試頁面點擊 Save', async () => {
    await page.waitForURL('**/MockMPPost/LandWebAtm');
    expect(hostOf(page), '必須是綠界模擬銀行').toBe(ECPAY_BANK_HOST);
    await expect(page.locator('#CurAmt')).toHaveValue(String(expectedTotal));
    await page.getByRole('button', { name: 'Save', exact: true }).click();
  });

  await test.step('等待綠界顯示付款成功，返回商店', async () => {
    await expect(page.getByText('付款成功', { exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(merchantTradeNo)).toBeVisible();
    await page.getByRole('link', { name: '返回商店' }).click();
    await page.waitForURL(`**/orders/${orderId}?payment=pending`);
  });

  await test.step('驗證訂單顯示「已付款」且狀態為 paid', async () => {
    const paidBadge = page.getByText('已付款', { exact: true });
    const checkButton = page.getByRole('button', { name: '查詢付款狀態' });

    // 頁面會自動查詢一次；綠界若尚未更新，再按按鈕重查
    await expect(async () => {
      if (await checkButton.isVisible()) await checkButton.click();
      await expect(paidBadge).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });

    await expect(page.getByText('付款成功！感謝您的購買。')).toBeVisible();
    expect((await api('GET', `/api/orders/${orderId}`)).status).toBe('paid');
    await page.screenshot({ path: SCREENSHOT_PATH, fullPage: true });
  });
});
