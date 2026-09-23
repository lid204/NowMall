import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { VnpayService } from './vnpay.service.js';

const SECRET = 'test-hash-secret-1234567890';
const TMN = 'TESTTMN01';

function signQuery(params: Record<string, string>, secret = SECRET): string {
  const keys = Object.keys(params).sort();
  const qs = keys.map((k) => `${k}=${encodeURIComponent(params[k] ?? '')}`).join('&');
  return createHmac('sha512', secret).update(qs, 'utf8').digest('hex').toUpperCase();
}

describe('VnpayService', () => {
  let service: VnpayService;

  beforeEach(() => {
    service = new VnpayService();
    process.env.VNPAY_TMN_CODE = TMN;
    process.env.VNPAY_HASH_SECRET = SECRET;
    process.env.VNPAY_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
    process.env.VNPAY_RETURN_URL = 'http://localhost:3000/payment/result';
    process.env.VNPAY_IPN_URL = 'http://localhost:3001/payments/vnpay/ipn';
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
