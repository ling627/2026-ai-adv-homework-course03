const { createApp, ref, computed, watch, onMounted } = Vue;

createApp({
  setup() {
    if (!Auth.requireAuth()) return {};

    const loading = ref(true);
    const submitting = ref(false);
    const cartItems = ref([]);
    const form = ref({
      recipientName: '', recipientEmail: '', recipientAddress: '',
      shippingMethod: '', isRemoteArea: false, isUrgent: false
    });
    const errors = ref({});

    const cartTotal = computed(function () {
      return cartItems.value.reduce(function (sum, item) {
        return sum + item.product.price * item.quantity;
      }, 0);
    });

    const quote = ref(null);
    const quoteFailed = ref(false);
    let quoteRequestId = 0;

    async function loadQuote() {
      const requestId = ++quoteRequestId;
      quote.value = null;
      quoteFailed.value = false;
      if (!form.value.shippingMethod || cartTotal.value === 0) return;
      try {
        const result = await fetchShippingQuote({
          subtotal: cartTotal.value,
          shippingMethod: form.value.shippingMethod,
          isRemoteArea: form.value.isRemoteArea,
          isUrgent: form.value.isUrgent
        });
        if (requestId === quoteRequestId) quote.value = result;
      } catch (e) {
        if (requestId === quoteRequestId) quoteFailed.value = true;
      }
    }

    watch(
      function () {
        return [cartTotal.value, form.value.shippingMethod, form.value.isRemoteArea, form.value.isUrgent];
      },
      loadQuote
    );

    function validate() {
      errors.value = {};
      if (!form.value.recipientName.trim()) errors.value.recipientName = '請輸入收件人姓名';
      if (!form.value.recipientEmail.trim()) {
        errors.value.recipientEmail = '請輸入 Email';
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.value.recipientEmail)) {
        errors.value.recipientEmail = 'Email 格式不正確';
      }
      if (!form.value.recipientAddress.trim()) {
        errors.value.recipientAddress = form.value.shippingMethod === 'convenience_store' ? '請輸入取貨門市' : '請輸入收件地址';
      }
      if (!form.value.shippingMethod) errors.value.shippingMethod = '請選擇配送方式';
      return Object.keys(errors.value).length === 0;
    }

    async function submitOrder() {
      if (!validate() || submitting.value || !quote.value) return;
      submitting.value = true;
      try {
        const res = await apiFetch('/api/orders', {
          method: 'POST',
          body: JSON.stringify(form.value)
        });
        Notification.show('訂單已建立，正在前往付款...', 'success');
        window.location.href = '/ecpay/payment/' + res.data.id;
      } catch (err) {
        Notification.show(err?.data?.message || '訂單建立失敗', 'error');
      } finally {
        submitting.value = false;
      }
    }

    onMounted(async function () {
      try {
        const res = await apiFetch('/api/cart');
        cartItems.value = res.data.items;
        if (cartItems.value.length === 0) {
          window.location.href = '/cart';
          return;
        }
      } catch (e) {
        window.location.href = '/cart';
        return;
      }
      loading.value = false;
    });

    return { loading, submitting, cartItems, form, errors, cartTotal, quote, quoteFailed, loadQuote, submitOrder };
  }
}).mount('#app');
