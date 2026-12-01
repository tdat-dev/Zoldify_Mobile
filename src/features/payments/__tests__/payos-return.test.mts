import assert from 'node:assert/strict';
import test from 'node:test';

import { isPayosReturnUrl } from '../payos-return.ts';

test('đóng WebView khi gặp deep link zoldify://', () => {
  assert.equal(isPayosReturnUrl('zoldify://payment/return?orderId=10', 'zoldify', 'https://zoldify.com'), true);
});

test('đóng WebView khi PayOS điều hướng về trang return/cancel của web prod hoặc staging', () => {
  assert.equal(isPayosReturnUrl('https://zoldify.com/payment/return?orderId=45', 'zoldify', 'https://zoldify.com'), true);
  assert.equal(isPayosReturnUrl('https://zoldify.com/payment/cancel?orderId=45', 'zoldify', 'https://zoldify.com'), true);
  assert.equal(isPayosReturnUrl('https://staging.zoldify.com/payment/cancel?topup=1', 'zoldify', 'https://zoldify.com'), true);
});

test('không đóng WebView khi đang ở trang thanh toán pay.payos.vn hoặc URL khác', () => {
  assert.equal(isPayosReturnUrl('https://pay.payos.vn/web/abc123', 'zoldify', 'https://zoldify.com'), false);
  assert.equal(isPayosReturnUrl('https://zoldify.com/orders/45', 'zoldify', 'https://zoldify.com'), false);
  assert.equal(isPayosReturnUrl('https://evil.example/payment/return', 'zoldify', 'https://zoldify.com'), false);
});
