import { BadRequestException, Logger } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VnpayService } from './vnpay.service.js';

const SECRET = 'test-hash-secret-1234567890';
const TMN = 'TESTTMN01';

function signQuery(params: Record<string, string>, secret = SECRET): string {
  // Mirrors VNPAY's canonical sortObject: encode key names, sort them,
  // encode values with spaces as `+`, join with `&`.
  const keys = Object.keys(params)
    .filter((key) => key !== 'vnp_SecureHash' && key !== 'vnp_SecureHashType')
    .map((key) => encodeURIComponent(key))
    .sort();
  const encode = (value: string) => encodeURIComponent(value).replace(/%20/g, '+');
  const qs = keys.map((key) => `${key}=${encode(params[key] ?? '')}`).join('&');
  return createHmac('sha512', secret).update(qs, 'utf8').digest('hex');
}

describe('VnpayService', () => {
  let service: VnpayService;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    service = new VnpayService();
    process.env.VNPAY_TMN_CODE = TMN;
    process.env.VNPAY_HASH_SECRET = SECRET;
    process.env.VNPAY_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
    process.env.VNPAY_RETURN_URL = 'http://localhost:3000/payment/result';
    process.env.VNPAY_IPN_URL = 'http://localhost:3001/payments/vnpay/ipn';
    // Legacy aliases start unset so canonical-name tests are isolated.
    delete process.env.VNP_TMN_CODE;
    delete process.env.VNP_HASH_SECRET;
    delete process.env.VNP_URL;
    delete process.env.VNP_RETURN_URL;
    delete process.env.VNP_IPN_URL;
    errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('resolves configuration from the legacy VNP_* aliases', () => {
    delete process.env.VNPAY_TMN_CODE;
    delete process.env.VNPAY_HASH_SECRET;
    delete process.env.VNPAY_URL;
    delete process.env.VNPAY_RETURN_URL;
    delete process.env.VNPAY_IPN_URL;
    process.env.VNP_TMN_CODE = 'LEGACYTMN';
    process.env.VNP_HASH_SECRET = 'legacy-secret';
    process.env.VNP_URL = 'https://legacy.example/pay';
    process.env.VNP_RETURN_URL = 'https://shop.example/payment/result';
    process.env.VNP_IPN_URL = 'https://api.example/payments/vnpay/ipn';

    expect(service.getConfig()).toEqual({
      tmnCode: 'LEGACYTMN',
      hashSecret: 'legacy-secret',
      url: 'https://legacy.example/pay',
      returnUrl: 'https://shop.example/payment/result',
      ipnUrl: 'https://api.example/payments/vnpay/ipn',
    });
  });

  it('prefers canonical VNPAY_* values when both naming conventions exist', () => {
    process.env.VNP_TMN_CODE = 'LEGACYTMN';
    process.env.VNP_HASH_SECRET = 'legacy-secret';
    process.env.VNP_URL = 'https://legacy.example/pay';
    process.env.VNP_RETURN_URL = 'https://legacy.example/result';
    process.env.VNP_IPN_URL = 'https://legacy.example/ipn';

    expect(service.getConfig()).toEqual({
      tmnCode: TMN,
      hashSecret: SECRET,
      url: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
      returnUrl: 'http://localhost:3000/payment/result',
      ipnUrl: 'http://localhost:3001/payments/vnpay/ipn',
    });
  });

  it('logs every missing required setting by name without exposing values', () => {
    process.env.VNPAY_TMN_CODE = '';
    process.env.VNPAY_HASH_SECRET = '';
    process.env.VNPAY_URL = '';
    process.env.VNPAY_RETURN_URL = '';

    expect(() => service.getConfig()).toThrow(BadRequestException);
    expect(errorSpy.mock.calls.map(([message]) => message)).toEqual([
      '[VNPAY Error] Thiếu biến môi trường: VNPAY_TMN_CODE (hoặc VNP_TMN_CODE)',
      '[VNPAY Error] Thiếu biến môi trường: VNPAY_HASH_SECRET (hoặc VNP_HASH_SECRET)',
      '[VNPAY Error] Thiếu biến môi trường: VNPAY_URL (hoặc VNP_URL)',
      '[VNPAY Error] Thiếu biến môi trường: VNPAY_RETURN_URL (hoặc VNP_RETURN_URL)',
    ]);
    expect(errorSpy.mock.calls.flat().join(' ')).not.toContain(SECRET);
  });

  it('builds a signed VNPAY sandbox URL', () => {
    const url = service.buildPaymentUrl({
      amount: 100000,
      txnRef: 'pay123',
      orderInfo: 'NowMall payment pay123',
      ipAddress: '127.0.0.1',
    });
    expect(url).toContain('sandbox.vnpayment.vn');
    expect(url).toContain('vnp_TxnRef=pay123');
    expect(url).toContain('vnp_Amount=10000000'); // 100000 * 100
    expect(url).toContain('vnp_SecureHash=');
    expect(url).toContain('vnp_SecureHashType=SHA512');
    expect(url).toContain(`vnp_TmnCode=${TMN}`);
    expect(url).not.toContain('vnp_IpnUrl=');
    const secureHash = url.match(/[?&]vnp_SecureHash=([0-9a-f]+)(?:&|$)/)?.[1];
    expect(secureHash).toMatch(/^[0-9a-f]{128}$/);
  });

  it('sends vnp_IpAddr (not vnp_IpAddress) with a safe fallback', () => {
    const url = service.buildPaymentUrl({
      amount: 50000,
      txnRef: 'payip',
      orderInfo: 'ip test',
      ipAddress: '',
    });
    expect(url).toContain('vnp_IpAddr=127.0.0.1');
    expect(url).not.toContain('vnp_IpAddress');
  });

  it('formats vnp_CreateDate as yyyyMMddHHmmss in GMT+7', () => {
    const before = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const url = service.buildPaymentUrl({
      amount: 50000,
      txnRef: 'paydate',
      orderInfo: 'date test',
      ipAddress: '127.0.0.1',
    });
    const after = new Date(Date.now() + 7 * 60 * 60 * 1000);

    const match = url.match(/vnp_CreateDate=(\d{14})/);
    expect(match).not.toBeNull();
    const created = match![1];

    // Parse the compact timestamp as Vietnam wall-clock time.
    const y = Number(created.slice(0, 4));
    const mo = Number(created.slice(4, 6));
    const d = Number(created.slice(6, 8));
    const h = Number(created.slice(8, 10));
    const mi = Number(created.slice(10, 12));
    const s = Number(created.slice(12, 14));

    // Compare against the Vietnam wall-clock window of the call.
    const asUtc = Date.UTC(y, mo - 1, d, h, mi, s);
    const lower = Date.UTC(
      before.getUTCFullYear(),
      before.getUTCMonth(),
      before.getUTCDate(),
      before.getUTCHours(),
      before.getUTCMinutes(),
      before.getUTCSeconds(),
    );
    const upper = Date.UTC(
      after.getUTCFullYear(),
      after.getUTCMonth(),
      after.getUTCDate(),
      after.getUTCHours(),
      after.getUTCMinutes(),
      after.getUTCSeconds(),
    );
    expect(asUtc).toBeGreaterThanOrEqual(lower);
    expect(asUtc).toBeLessThanOrEqual(upper + 1000);
  });

  it('encodes vnp_Amount as an integer string with no decimals', () => {
    const url = service.buildPaymentUrl({
      amount: 99999,
      txnRef: 'payamt',
      orderInfo: 'amount test',
      ipAddress: '127.0.0.1',
    });
    expect(url).toContain('vnp_Amount=9999900');
    expect(url).not.toMatch(/vnp_Amount=\d+\.\d+/);
  });

  it('signs with HMAC-SHA512 over alphabetically sorted, form-encoded params', () => {
    const url = service.buildPaymentUrl({
      amount: 100000,
      txnRef: 'paysign',
      orderInfo: 'NowMall payment with spaces & symbols',
      ipAddress: '127.0.0.1',
    });

    // The orderInfo contains spaces and an ampersand — both must be encoded
    // (spaces as `+`, `&` as %26) before hashing, per VNPAY's canonical form.
    expect(url).toContain('vnp_OrderInfo=NowMall+payment+with+spaces+%26+symbols');

    // Reconstruct the signed query from the URL and re-verify with the
    // reference signer to prove sort + encode + HMAC-SHA512 round-trip.
    // Values are decoded first, mirroring how Express hands @Query() the
    // decoded params when VNPAY redirects back to the return URL.
    const query = url.slice(url.indexOf('?') + 1);
    const flat: Record<string, string> = {};
    for (const pair of query.split('&')) {
      const eq = pair.indexOf('=');
      const key = pair.slice(0, eq);
      const raw = pair.slice(eq + 1);
      flat[key] = decodeURIComponent(raw.replace(/\+/g, ' '));
    }
    const result = service.verifyQuery(flat);
    expect(result.valid).toBe(true);
  });

  it('excludes vnp_SecureHash and vnp_SecureHashType from the signed data', () => {
    const params: Record<string, string> = {
      vnp_Amount: '10000000',
      vnp_TxnRef: 'pay123',
      vnp_ResponseCode: '00',
    };
    const hash = signQuery(params);
    // signQuery itself excludes the metadata keys; verifyQuery must too.
    const result = service.verifyQuery({
      ...params,
      vnp_SecureHash: hash,
      vnp_SecureHashType: 'SHA512',
    });
    expect(result.valid).toBe(true);
  });

  it('rejects non-positive amount', () => {
    expect(() =>
      service.buildPaymentUrl({ amount: 0, txnRef: 'x', orderInfo: 'y', ipAddress: '1.1.1.1' }),
    ).toThrow();
  });

  it('accepts a correctly signed return query', () => {
    const params: Record<string, string> = {
      vnp_Amount: '10000000',
      vnp_BankCode: 'NCB',
      vnp_OrderInfo: 'NowMall payment pay123',
      vnp_ResponseCode: '00',
      vnp_TmnCode: TMN,
      vnp_TransactionNo: '14123456',
      vnp_TransactionStatus: '00',
      vnp_TxnRef: 'pay123',
      vnp_PayDate: '20260923190000',
    };
    const hash = signQuery(params);
    const result = service.verifyQuery({ ...params, vnp_SecureHash: hash, vnp_SecureHashType: 'SHA512' });
    expect(result.valid).toBe(true);
    expect(result.params.vnp_TxnRef).toBe('pay123');
  });

  it('rejects a tampered amount (signature mismatch)', () => {
    const params: Record<string, string> = {
      vnp_Amount: '10000000',
      vnp_TxnRef: 'pay123',
      vnp_ResponseCode: '00',
    };
    const hash = signQuery(params);
    const tampered = { ...params, vnp_Amount: '1', vnp_SecureHash: hash };
    const result = service.verifyQuery(tampered);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('signature mismatch');
  });

  it('rejects missing signature', () => {
    const result = service.verifyQuery({ vnp_TxnRef: 'x' });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('missing signature');
  });

  it('rejects wrong secret signature', () => {
    const params: Record<string, string> = { vnp_Amount: '100', vnp_TxnRef: 'pay123' };
    const hash = signQuery(params, 'wrong-secret');
    const result = service.verifyQuery({ ...params, vnp_SecureHash: hash });
    expect(result.valid).toBe(false);
  });

  it('verifies amount against expected dong', () => {
    expect(service.verifyAmount('10000000', 100000)).toBe(true);
    expect(service.verifyAmount('10000000', 200000)).toBe(false);
    expect(service.verifyAmount(undefined, 100000)).toBe(false);
  });

  it('verifies txnRef', () => {
    expect(service.verifyTxnRef('pay123', 'pay123')).toBe(true);
    expect(service.verifyTxnRef('other', 'pay123')).toBe(false);
    expect(service.verifyTxnRef(undefined, 'pay123')).toBe(false);
  });
});
