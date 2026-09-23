import { BadRequestException, Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';

export type VnpayConfig = {
  tmnCode: string;
  hashSecret: string;
  url: string;
  returnUrl: string;
  ipnUrl?: string;
};

export type BuildPaymentUrlInput = {
  amount: number; // integer VND (whole dong)
  txnRef: string; // our payment id / vnp_TxnRef
  orderInfo: string;
  ipAddress: string;
  orderId?: string;
};

/**
 * VNPAY Sandbox payment URL builder + HMAC-SHA512 signature verifier.
 * Secrets come from env only — never hard-coded, never logged.
 *
 * Spec essentials:
 *  - sort params alphabetically (excluding vnp_SecureHash, vnp_SecureHashType)
 *  - sign query string with HMAC-SHA512(hashSecret), hex uppercase
 *  - amount is integer VND * 100 for VNPAY (vnp_Amount)
 */
@Injectable()
export class VnpayService {
  getConfig(): VnpayConfig {
    const tmnCode = process.env.VNPAY_TMN_CODE;
    const hashSecret = process.env.VNPAY_HASH_SECRET;
    const url = process.env.VNPAY_URL;
    const returnUrl = process.env.VNPAY_RETURN_URL;
    if (
      tmnCode == null ||
      tmnCode === '' ||
      hashSecret == null ||
      hashSecret === '' ||
      url == null ||
      url === '' ||
      returnUrl == null ||
      returnUrl === ''
    ) {
      throw new BadRequestException('VNPAY is not configured');
    }
    return {
      tmnCode,
      hashSecret,
      url,
      returnUrl,
      ipnUrl: process.env.VNPAY_IPN_URL,
    };
  }

  /** Build the redirect URL for VNPAY Sandbox. */
  buildPaymentUrl(input: BuildPaymentUrlInput): string {
    const cfg = this.getConfig();
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      throw new BadRequestException('amount must be a positive integer (VND)');
    }

    const params: Record<string, string> = {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: cfg.tmnCode,
      // VNPAY expects amount * 100 (no decimals).
      vnp_Amount: String(input.amount * 100),
      vnp_CurrCode: 'VND',
      vnp_TxnRef: input.txnRef,
      vnp_OrderInfo: input.orderInfo,
      vnp_OrderType: 'other',
      vnp_Locale: 'vn',
      vnp_ReturnUrl: cfg.returnUrl,
      vnp_CreateDate: this.nowCompact(),
      vnp_IpAddress: input.ipAddress || '127.0.0.1',
    };
    if (cfg.ipnUrl != null && cfg.ipnUrl !== '') {
      params.vnp_IpnUrl = cfg.ipnUrl;
    }

    const query = this.buildQueryString(params);
    const hash = this.sign(query, cfg.hashSecret);
    return `${cfg.url}?${query}&vnp_SecureHash=${hash}&vnp_SecureHashType=SHA512`;
  }

  /**
   * Verify a VNPAY return/IPN query. Returns normalized params when signature is valid.
   * Never trust status from the client — only a verified signature is accepted.
   */
  verifyQuery(query: Record<string, string | string[] | undefined>): {
    valid: boolean;
    params: Record<string, string>;
    reason?: string;
  } {
    const cfg = this.getConfig();
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(query)) {
      if (v == null) continue;
      flat[k] = Array.isArray(v) ? (v[0] ?? '') : String(v);
    }

    const receivedHash = (flat.vnp_SecureHash ?? '').toLowerCase();
    if (receivedHash === '') {
      return { valid: false, params: flat, reason: 'missing signature' };
    }

    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(flat)) {
      if (k === 'vnp_SecureHash' || k === 'vnp_SecureHashType') continue;
      params[k] = v;
    }

    const expected = this.sign(this.buildQueryString(params), cfg.hashSecret).toLowerCase();
    if (expected !== receivedHash) {
      return { valid: false, params: flat, reason: 'signature mismatch' };
    }
    return { valid: true, params };
  }

  /**
   * Verify amount: vnp_Amount is amount*100 (integer VND).
   * `expectedDong` is the Payment.amount as integer VND.
   */
  verifyAmount(vnpAmount: string | undefined, expectedDong: number): boolean {
    if (vnpAmount == null) return false;
    const n = Number(vnpAmount);
    if (!Number.isFinite(n)) return false;
    return n === expectedDong * 100;
  }

  /** Verify vnp_TxnRef matches the payment we created. */
  verifyTxnRef(vnpTxnRef: string | undefined, expected: string): boolean {
    return vnpTxnRef != null && vnpTxnRef === expected;
  }

  // ----- helpers -----

  private buildQueryString(params: Record<string, string>): string {
    const keys = Object.keys(params).sort();
    return keys.map((k) => `${k}=${encodeURIComponent(params[k] ?? '')}`).join('&');
  }

  private sign(query: string, secret: string): string {
    return createHmac('sha512', secret).update(query, 'utf8').digest('hex').toUpperCase();
  }

  private nowCompact(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return (
      `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
      `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
    );
  }
}
