import { BadRequestException, Injectable, Logger } from '@nestjs/common';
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
  private readonly logger = new Logger(VnpayService.name);

  /**
   * Resolves a logical setting from its canonical VNPAY_* name or the legacy
   * VNP_* alias. Empty strings count as missing, never as valid values.
   */
  private readEnv(...names: string[]): string | undefined {
    for (const name of names) {
      const value = process.env[name];
      if (value != null && value !== '') return value;
    }
    return undefined;
  }

  getConfig(): VnpayConfig {
    const tmnCode = this.readEnv('VNPAY_TMN_CODE', 'VNP_TMN_CODE');
    const hashSecret = this.readEnv('VNPAY_HASH_SECRET', 'VNP_HASH_SECRET');
    const url = this.readEnv('VNPAY_URL', 'VNP_URL');
    const returnUrl = this.readEnv('VNPAY_RETURN_URL', 'VNP_RETURN_URL');
    const ipnUrl = this.readEnv('VNPAY_IPN_URL', 'VNP_IPN_URL');

    const missing: string[] = [];
    if (tmnCode == null) missing.push('VNPAY_TMN_CODE (hoặc VNP_TMN_CODE)');
    if (hashSecret == null) missing.push('VNPAY_HASH_SECRET (hoặc VNP_HASH_SECRET)');
    if (url == null) missing.push('VNPAY_URL (hoặc VNP_URL)');
    if (returnUrl == null) missing.push('VNPAY_RETURN_URL (hoặc VNP_RETURN_URL)');

    if (missing.length > 0) {
      // Log names only — never values (the hash secret must not leak).
      for (const name of missing) {
        this.logger.error(`[VNPAY Error] Thiếu biến môi trường: ${name}`);
      }
      throw new BadRequestException('VNPAY is not configured');
    }

    // Non-null assertions are safe: every required name was checked above.
    return {
      tmnCode: tmnCode as string,
      hashSecret: hashSecret as string,
      url: url as string,
      returnUrl: returnUrl as string,
      ipnUrl,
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
      // VNPAY expects amount * 100 as an integer string (no decimals).
      vnp_Amount: String(Math.floor(input.amount * 100)),
      vnp_CurrCode: 'VND',
      vnp_TxnRef: input.txnRef,
      vnp_OrderInfo: input.orderInfo,
      vnp_OrderType: 'other',
      vnp_Locale: 'vn',
      vnp_ReturnUrl: cfg.returnUrl,
      // VNPAY requires yyyyMMddHHmmss in GMT+7 (Vietnam time).
      vnp_CreateDate: this.nowCompact(),
      vnp_IpAddr: input.ipAddress || '127.0.0.1',
    };
    // NOTE: vnp_IpnUrl is intentionally NOT sent — VNPAY rejects unknown
    // params in the payment request URL (signature mismatch).

    // VNPAY sample flow: sortObject once, then signData and the redirect
    // query string are the SAME string — they can never diverge.
    const sorted = this.sortObject(params);
    const signData = this.stringifySortedObject(sorted);
    const signedHash = this.sign(signData, cfg.hashSecret);

    return `${cfg.url}?${signData}&vnp_SecureHash=${signedHash}&vnp_SecureHashType=SHA512`;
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

    const expected = this.sign(
      this.stringifySortedObject(this.sortObject(params)),
      cfg.hashSecret,
    ).toLowerCase();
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

  /**
   * VNPAY's canonical Node.js sample: encode key names, sort those encoded
   * names, encode values and replace encoded spaces with `+`.
   */
  private sortObject(obj: Record<string, string>): Record<string, string> {
    const sorted: Record<string, string> = {};
    const keys: string[] = [];
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        keys.push(encodeURIComponent(key));
      }
    }
    keys.sort();
    for (const key of keys) {
      const value = obj[key];
      if (value == null) continue;
      sorted[key] = encodeURIComponent(value).replace(/%20/g, '+');
    }
    return sorted;
  }

  private stringifySortedObject(sorted: Record<string, string>): string {
    return Object.keys(sorted)
      .map((key) => `${key}=${sorted[key]}`)
      .join('&');
  }

  private sign(query: string, secret: string): string {
    // VNPAY expects lowercase hex — no .toUpperCase().
    return createHmac('sha512', secret).update(query, 'utf8').digest('hex');
  }

  private nowCompact(): string {
    // Build from a UTC-shifted Date so the result is stable regardless of the
    // backend host's configured timezone. Vietnam is UTC+7 year-round.
    const vietnamTime = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const p = (n: number) => String(n).padStart(2, '0');
    return (
      `${vietnamTime.getUTCFullYear()}${p(vietnamTime.getUTCMonth() + 1)}${p(
        vietnamTime.getUTCDate(),
      )}` +
      `${p(vietnamTime.getUTCHours())}${p(vietnamTime.getUTCMinutes())}${p(
        vietnamTime.getUTCSeconds(),
      )}`
    );
  }
}
