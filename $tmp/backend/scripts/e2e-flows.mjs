/**
 * E2E flow audit — runs against an ISOLATED scratch backend (port from BASE env).
 * Never prints tokens, passwords or HMAC secrets.
 *
 * Flows covered:
 *  1. Buyer: register → address → 2-shop multi-cart → prepare → VNPAY create →
 *     signed sandbox IPN → split orders → immutable address snapshot.
 *  2. Seller wallet: create withdrawal → admin approve → complete → reject; guards.
 *  3. Tracking: PREPARING → PACKED → SHIPPING (carrier required) → standalone update.
 *  4. Livestream/realtime: create → start → attach product → socket join/like/comment/pin → end.
 */
import { createHmac } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const BASE = process.env.AUDIT_BASE_URL ?? 'http://localhost:3011';
const results = [];
const ok = (name, cond, detail = {}) =>
  results.push({ check: name, ok: Boolean(cond), ...detail });

async function api(pathname, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body != null ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty body */ }
  return { status: res.status, body: json };
}

function canonical(params) {
  const encoded = Object.keys(params).map((k) => encodeURIComponent(k));
  encoded.sort();
  return encoded
    .map((k) => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, '+')}`)
    .join('&');
}
const sign = (params, secret) =>
  createHmac('sha512', secret).update(canonical(params), 'utf8').digest('hex');

const vietnamNow = () => {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
};

const hashSecret = process.env.VNPAY_HASH_SECRET ?? process.env.VNP_HASH_SECRET;
ok('env-hash-secret-present', Boolean(hashSecret && hashSecret !== ''));

// ── 1. buyer flow ──────────────────────────────────────────────────────
const email = `e2e.audit.${Date.now()}@nowmall.local`;
const password = 'E2eAudit!2026';
let r = await api('/auth/register', { method: 'POST', body: { email, password, fullName: 'E2E Audit Buyer' } });
ok('buyer-register', r.status === 201 || r.status === 200);

r = await api('/auth/login', { method: 'POST', body: { email, password } });
ok('buyer-login', r.status === 200);
const buyer = r.body?.accessToken ?? null;
ok('buyer-token-issued', Boolean(buyer));

r = await api('/addresses', {
  method: 'POST', token: buyer,
  body: {
    receiverName: 'E2E Audit Buyer', phoneNumber: '0900000000',
    province: 'TP.HCM', district: 'Quận 1', ward: 'Phường Bến Nghé',
    streetAddress: '1 Đường E2E Audit', isDefault: true,
  },
});
ok('buyer-address-create', (r.status === 201 || r.status === 200) && typeof r.body?.id === 'string');
const addressId = r.body?.id;

r = await api('/products?limit=50');
const rows = Array.isArray(r.body) ? r.body : (r.body?.data ?? []);
const active = rows.filter((p) => p.status === 'ACTIVE');
const shopOf = (p) => p.shop?.id ?? p.shopId;
const byShop = new Map();
for (const p of active) {
  const sid = shopOf(p);
  if (sid && !byShop.has(sid)) byShop.set(sid, p);
}
const picks = [...byShop.values()].slice(0, 2);
ok('two-shop-products-found', picks.length === 2 && new Set(picks.map(shopOf)).size === 2);

for (const p of picks) {
  r = await api('/cart/items', { method: 'POST', token: buyer, body: { productId: p.id, quantity: 1 } });
  ok(`cart-add-${p.id.slice(0, 6)}`, r.status === 201 || r.status === 200 || r.status === 201);
}
r = await api('/cart', { token: buyer });
const cartItems = (Array.isArray(r.body) ? r.body : (r.body?.items ?? [])).map((i) => i.id);
ok('cart-two-items', cartItems.length === 2);

r = await api('/checkout/prepare', { method: 'POST', token: buyer, body: { itemIds: cartItems, addressId } });
ok('checkout-prepare', (r.status === 200 || r.status === 201) && Array.isArray(r.body?.shops) && r.body.shops.length === 2, { status: r.status });
ok('checkout-address-snapshot', r.body?.shippingAddress?.receiverName === 'E2E Audit Buyer' && r.body?.shippingAddress?.streetAddress === '1 Đường E2E Audit');

r = await api('/payments/vnpay/create', { method: 'POST', token: buyer, body: { itemIds: cartItems, addressId } });
const payment = r.body?.payment;
const paymentUrl = r.body?.paymentUrl;
ok('payment-create', (r.status === 201 || r.status === 200) && payment?.id != null && typeof paymentUrl === 'string');
if (payment != null && paymentUrl) {
  const url = new URL(paymentUrl);
  const q = Object.fromEntries(url.searchParams.entries());
  const { vnp_SecureHash, vnp_SecureHashType, ...params } = q;
  const expected = sign(params, hashSecret);
  ok('payment-url-signature', expected === (vnp_SecureHash ?? '').toLowerCase());
  ok('payment-url-amount', params.vnp_Amount === String(Math.trunc(Number(payment.amount)) * 100));
  ok('payment-url-txnref', params.vnp_TxnRef === payment.vnpTxnRef);
  ok('payment-url-has-no-ipn', !('vnp_IpnUrl' in params));
  ok('payment-snapshot-address', payment.itemsSnapshot?.shippingAddress?.receiverName === 'E2E Audit Buyer');

  // Wrong-signature IPN must be rejected with RspCode 97 and mutate nothing.
  const bad = await api(`/payments/vnpay/ipn?${new URLSearchParams({ ...params, vnp_SecureHash: 'deadbeef' })}`);
  ok('ipn-bad-signature-97', bad.body?.RspCode === '97');

  // Valid signed IPN → orders split, snapshots written.
  const ipnParams = {
    vnp_Amount: params.vnp_Amount,
    vnp_BankCode: 'NCB',
    vnp_PayDate: vietnamNow(),
    vnp_ResponseCode: '00',
    vnp_TmnCode: params.vnp_TmnCode,
    vnp_TransactionNo: '1397132999',
    vnp_TransactionStatus: '00',
    vnp_TxnRef: payment.vnpTxnRef,
  };
  const ipnQuery = new URLSearchParams({ ...ipnParams, vnp_SecureHash: sign(ipnParams, hashSecret), vnp_SecureHashType: 'SHA512' });
  const good = await api(`/payments/vnpay/ipn?${ipnQuery}`);
  ok('ipn-confirm-00', good.body?.RspCode === '00', { rsp: good.body?.RspCode });

  // Duplicate delivery of the same IPN → RspCode 02, no double orders.
  const dup = await api(`/payments/vnpay/ipn?${ipnQuery}`);
  ok('ipn-duplicate-02', dup.body?.RspCode === '02', { rsp: dup.body?.RspCode });
}

// Orders split per shop + immutable snapshot
r = await api('/orders', { token: buyer });
const orders = r.body?.data ?? r.body ?? [];
ok('buyer-orders-created', Array.isArray(orders) && orders.length === 2);
if (Array.isArray(orders)) {
  ok('buyer-orders-snapshot-immutable', orders.every((o) => o.shippingAddressSnapshot?.receiverName === 'E2E Audit Buyer'));
  ok('buyer-orders-prefetching', orders.every((o) => o.status === 'PREPARING'));
}

// Address update must not rewrite the order snapshot
await api(`/addresses/${addressId}`, { method: 'PATCH', token: buyer, body: { streetAddress: '999 Đường khác' } });
r = await api('/orders', { token: buyer });
const ordersAfter = r.body?.data ?? r.body ?? [];
ok('address-update-does-not-rewrite-snapshot', Array.isArray(ordersAfter) && ordersAfter.every((o) => o.shippingAddressSnapshot?.streetAddress === '1 Đường E2E Audit'));

// ── 2. wallet / withdrawal flow (seller 1) ─────────────────────────────
r = await api('/auth/login', { method: 'POST', body: { email: process.env.SELLER_EMAIL, password: process.env.SELLER_PASSWORD } });
ok('seller1-login', r.status === 200);
const seller1 = r.body?.accessToken ?? null;
r = await api('/seller/wallet', { token: seller1 });
const walletBefore = { balance: Number(r.body?.balance ?? NaN), pendingBalance: Number(r.body?.pendingBalance ?? NaN) };
ok('seller1-wallet-readable', r.status === 200 && Number.isFinite(walletBefore.balance));
ok('seller1-wallet-credited', walletBefore.balance > 0, { balance: walletBefore.balance });

const WD = 100_000;
r = await api('/seller/wallet/withdrawals', { method: 'POST', token: seller1, body: { amount: WD, bankName: 'Vietcombank', accountNumber: '0123456789', accountName: 'SELLER ONE' } });
const withdrawalId = r.body?.id ?? r.body?.withdrawal?.id;
ok('withdrawal-create', (r.status === 201 || r.status === 200) && typeof withdrawalId === 'string', { status: r.status });
r = await api('/seller/wallet', { token: seller1 });
{
  const after = Number(r.body?.balance ?? NaN), pending = Number(r.body?.pendingBalance ?? NaN);
  ok('withdrawal-moves-to-pending', Math.abs(after - (walletBefore.balance - WD)) < 0.01 && Math.abs(pending - (walletBefore.pendingBalance + WD)) < 0.01, { after, pending });
}

r = await api('/seller/wallet/withdrawals', { method: 'POST', token: seller1, body: { amount: 999_999_999_999, bankName: 'Vietcombank', accountNumber: '0123456789', accountName: 'SELLER ONE' } });
ok('withdrawal-overdraft-rejected', r.status >= 400 && r.status < 500, { status: r.status });

r = await api('/auth/login', { method: 'POST', body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } });
ok('admin-login', r.status === 200);
const admin = r.body?.accessToken ?? null;

if (withdrawalId) {
  r = await api(`/admin/withdrawals/${withdrawalId}/approve`, { method: 'PATCH', token: admin, body: { adminNote: 'E2E audit' } });
  ok('withdrawal-approve', r.status === 200 && (r.body?.status === 'APPROVED'));
  r = await api(`/admin/withdrawals/${withdrawalId}/complete`, { method: 'PATCH', token: admin, body: { adminNote: 'E2E audit paid' } });
  ok('withdrawal-complete', r.status === 200 && (r.body?.status === 'COMPLETED'));
  r = await api('/seller/wallet', { token: seller1 });
  ok('withdrawal-complete-consumes-pending', Math.abs(Number(r.body?.pendingBalance) - walletBefore.pendingBalance) < 0.01, { pendingBalance: Number(r.body?.pendingBalance) });

  // reject path restores funds
  r = await api('/seller/wallet/withdrawals', { method: 'POST', token: seller1, body: { amount: 50_000, bankName: 'Vietcombank', accountNumber: '0123456789', accountName: 'SELLER ONE' } });
  const rejectId = r.body?.id ?? r.body?.withdrawal?.id;
  if (rejectId) {
    r = await api(`/admin/withdrawals/${rejectId}/reject`, { method: 'PATCH', token: admin, body: { adminNote: 'E2E reject' } });
    ok('withdrawal-reject', r.status === 200 && r.body?.status === 'REJECTED');
    r = await api('/seller/wallet', { token: seller1 });
    ok('withdrawal-reject-restores-balance', Math.abs(Number(r.body?.balance) - (walletBefore.balance - WD)) < 0.01, { balance: Number(r.body?.balance) });
  } else {
    ok('withdrawal-reject', false, { detail: 'second withdrawal was not created' });
  }
}

// ── 3. tracking flow (seller 2) ────────────────────────────────────────
r = await api('/auth/login', { method: 'POST', body: { email: process.env.SELLER2_EMAIL, password: process.env.SELLER2_PASSWORD } });
ok('seller2-login', r.status === 200);
const seller2 = r.body?.accessToken ?? null;
r = await api('/seller/orders?limit=5', { token: seller2 });
const sellerOrders = r.body?.data ?? r.body ?? [];
const target = sellerOrders.find((o) => o.status === 'PREPARING');
ok('seller2-has-preparing-order', Boolean(target));
if (target) {
  const id = target.id;
  r = await api(`/seller/orders/${id}/status`, { method: 'PATCH', token: seller2, body: { status: 'SHIPPING' } });
  ok('packed-required-before-shipping', r.status === 400, { status: r.status });
  r = await api(`/seller/orders/${id}/status`, { method: 'PATCH', token: seller2, body: { status: 'PACKED' } });
  ok('order-packed', r.status === 200 && r.body?.status === 'PACKED');
  r = await api(`/seller/orders/${id}/status`, { method: 'PATCH', token: seller2, body: { status: 'SHIPPING' } });
  ok('shipping-requires-carrier', r.status === 400, { status: r.status });
  r = await api(`/seller/orders/${id}/status`, { method: 'PATCH', token: seller2, body: { status: 'SHIPPING', carrierName: 'GHN', trackingCode: 'GHNE2E0001', estimatedDelivery: new Date(Date.now() + 3 * 86400000).toISOString() } });
  ok('shipping-with-carrier', r.status === 200 && r.body?.trackingCode === 'GHNE2E0001' && r.body?.carrierName === 'GHN', { status: r.status });
  r = await api(`/seller/orders/${id}/tracking`, { method: 'PATCH', token: seller2, body: { carrierName: 'GHTK', trackingCode: 'GHTKE2E0002', estimatedDelivery: new Date(Date.now() + 2 * 86400000).toISOString() } });
  ok('tracking-update', r.status === 200 && r.body?.trackingCode === 'GHTKE2E0002');
}

// ── 4. livestream / realtime flow (seller 2) ───────────────────────────
r = await api('/shops/me', { token: seller2 });
const shopId = r.body?.id ?? r.body?.shop?.id;
ok('seller2-shop-resolved', typeof shopId === 'string');

const require2 = createRequire(path.resolve('C:/wamp64/www/luanvantotnghiep/frontend/package.json'));
let socketClient = null;
try { socketClient = require2('socket.io-client'); } catch (err) { ok('socket-client-load', false, { error: String(err) }); }

if (shopId) {
  r = await api('/products?limit=50');
  const prodRows = Array.isArray(r.body) ? r.body : (r.body?.data ?? []);
  const ownProduct = prodRows.find((p) => p.status === 'ACTIVE' && (p.shop?.id ?? p.shopId) === shopId);
  ok('seller2-product-found', Boolean(ownProduct));

  r = await api(`/seller/shops/${shopId}/livestreams`, { method: 'POST', token: seller2, body: { title: 'E2E Audit Live', description: 'Isolated audit room' } });
  const liveId = r.body?.id;
  ok('livestream-create', (r.status === 201 || r.status === 200) && typeof liveId === 'string', { status: r.status });

  if (liveId) {
    r = await api(`/seller/shops/${shopId}/livestreams/${liveId}/start`, { method: 'PATCH', token: seller2 });
    ok('livestream-start', r.status === 200 && r.body?.status === 'LIVE', { status: r.body?.status });

    if (ownProduct) {
      r = await api(`/seller/shops/${shopId}/livestreams/${liveId}/products/${ownProduct.id}`, { method: 'POST', token: seller2 });
      ok('livestream-attach-product', r.status === 201 || r.status === 200, { status: r.status });
    }

    if (socketClient) {
      const connect = (token) => new Promise((resolve, reject) => {
        const socket = socketClient.io(`${BASE}/live`, { auth: { token }, transports: ['websocket'], reconnection: false, timeout: 5000 });
        const timer = setTimeout(() => reject(new Error('socket timeout')), 5000);
        socket.on('connect', () => { clearTimeout(timer); resolve(socket); });
        socket.on('connect_error', (err) => { clearTimeout(timer); reject(err); });
      });
      try {
        const sellerSocket = await connect(seller2);
        const buyerSocket = await connect(buyer);
        const joinAck = (socket, livestreamId) => new Promise((resolve) => socket.emit('live:join', { livestreamId }, resolve));
        const sellerJoin = await joinAck(sellerSocket, liveId);
        ok('socket-seller-join', sellerJoin?.viewerCount >= 1, { viewerCount: sellerJoin?.viewerCount });
        const buyerJoin = await joinAck(buyerSocket, liveId);
        ok('socket-buyer-join', buyerJoin?.viewerCount >= 2, { viewerCount: buyerJoin?.viewerCount });

        const waitEvent = (socket, event, ms = 5000) => new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`${event} timeout`)), ms);
          socket.once(event, (payload) => { clearTimeout(timer); resolve(payload); });
        });

        buyerSocket.emit('live:like', { livestreamId: liveId });
        const like = await waitEvent(buyerSocket, 'live:like-update');
        ok('socket-like-broadcast', like?.likeCount >= 1);

        buyerSocket.emit('live:comment', { livestreamId: liveId, content: 'E2E audit comment' });
        const comment = await waitEvent(sellerSocket, 'live:comment-new');
        ok('socket-comment-broadcast', comment?.content === 'E2E audit comment');

        if (ownProduct) {
          sellerSocket.emit('live:pin-product', { livestreamId: liveId, productId: ownProduct.id });
          const pinned = await waitEvent(buyerSocket, 'live:product-pinned');
          ok('socket-pin-broadcast', pinned?.productId === ownProduct.id);
        }

        sellerSocket.disconnect();
        buyerSocket.disconnect();
        ok('socket-realtime', true);
      } catch (err) {
        ok('socket-realtime', false, { error: err.message });
      }
    }

    r = await api(`/seller/shops/${shopId}/livestreams/${liveId}/end`, { method: 'PATCH', token: seller2 });
    ok('livestream-end', r.status === 200 && r.body?.status === 'ENDED', { status: r.body?.status });
    r = await api(`/livestreams?status=LIVE`);
    ok('livestream-not-listed-after-end', !(Array.isArray(r.body) && r.body.some((s) => s.id === liveId)));
  }
}

for (const row of results) console.log(JSON.stringify(row));
const failed = results.filter((x) => !x.ok);
console.log(JSON.stringify({ summary: { total: results.length, passed: results.length - failed.length, failed: failed.length } }));
if (failed.length > 0) process.exitCode = 1;
