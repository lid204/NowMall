import 'dotenv/config';

const BASE = 'http://localhost:3001';

async function json(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, options);
  let body = null;
  try { body = await res.json(); } catch {}
  return { status: res.status, body };
}

async function login(email, password) {
  const result = await json('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return { status: result.status, token: result.body?.accessToken ?? null, role: result.body?.user?.role ?? null };
}

function auth(token) {
  return { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
}

const results = [];
const admin = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
const seller = await login(process.env.SELLER_EMAIL, process.env.SELLER_PASSWORD);
results.push({ check: 'admin-login', status: admin.status, ok: admin.status === 200, role: admin.role });
results.push({ check: 'seller-login', status: seller.status, ok: seller.status === 200, role: seller.role });

if (seller.token) {
  const wallet = await json('/seller/wallet', { headers: auth(seller.token) });
  const withdrawals = await json('/seller/wallet/withdrawals?limit=5', { headers: auth(seller.token) });
  const orders = await json('/seller/orders?limit=5', { headers: auth(seller.token) });
  results.push({ check: 'seller-wallet', status: wallet.status, ok: wallet.status === 200, hasBalances: typeof wallet.body?.balance === 'string' && typeof wallet.body?.pendingBalance === 'string' });
  results.push({ check: 'seller-withdrawals', status: withdrawals.status, ok: withdrawals.status === 200 && Array.isArray(withdrawals.body?.data) });
  results.push({ check: 'seller-orders-tracking-contract', status: orders.status, ok: orders.status === 200 && Array.isArray(orders.body?.data), sampleFields: orders.body?.data?.[0] ? ['carrierName','trackingCode','estimatedDelivery'].every(k => k in orders.body.data[0]) : 'no-orders' });
}

if (admin.token) {
  const withdrawals = await json('/admin/withdrawals?limit=5', { headers: auth(admin.token) });
  const lives = await json('/admin/livestreams', { headers: auth(admin.token) });
  results.push({ check: 'admin-withdrawals', status: withdrawals.status, ok: withdrawals.status === 200 && Array.isArray(withdrawals.body?.data) });
  results.push({ check: 'admin-seller-lives', status: lives.status, ok: lives.status === 200 && Array.isArray(lives.body) });
}

const redis = await json('/health/redis');
const streamStatus = await json('/streaming/status');
const liveList = await json('/livestreams?status=LIVE');
results.push({ check: 'redis-health', status: redis.status, ok: redis.status === 200 && redis.body?.status === 'ok' });
results.push({ check: 'streaming-status', status: streamStatus.status, ok: streamStatus.status === 200, configured: streamStatus.body?.configured });
results.push({ check: 'live-list', status: liveList.status, ok: liveList.status === 200 && Array.isArray(liveList.body), count: Array.isArray(liveList.body) ? liveList.body.length : null });

for (const row of results) console.log(JSON.stringify(row));
if (results.some((r) => !r.ok)) process.exitCode = 1;
