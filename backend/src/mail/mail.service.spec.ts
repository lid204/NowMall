import { Prisma } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { createTransport } = vi.hoisted(() => ({ createTransport: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport } }));

import { MailService, renderOrderConfirmation } from './mail.service.js';

const SMTP_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'FRONTEND_URL'] as const;
const savedEnv: Record<string, string | undefined> = {};

function makeOrder() {
  return {
    id: 'order-1',
    orderCode: 'ORD-20261119-TEST',
    userId: 'u1',
    fullName: 'Nguyễn Văn A',
    customerPaidAmount: new Prisma.Decimal('130000.00'),
    totalAmount: new Prisma.Decimal('130000.00'),
    sellerDiscountAmount: new Prisma.Decimal('10000.00'),
    adminDiscountAmount: new Prisma.Decimal('5000.00'),
    shippingDiscountAmount: new Prisma.Decimal('2000.00'),
    shippingAddressSnapshot: {
      receiverName: 'Nguyễn Văn A',
      phoneNumber: '0900000000',
      streetAddress: 'Số 1 <Ngõ 2>',
      ward: 'Dịch Vọng',
      district: 'Cầu Giấy',
      province: 'Hà Nội',
    },
    user: { fullName: 'Nguyễn Văn A', email: 'buyer@example.test' },
    items: [
      {
        id: 'item1',
        productName: 'Áo & Quần "đặc biệt"',
        quantity: 2,
        unitPrice: new Prisma.Decimal('50000.00'),
      },
    ],
    payment: { paymentMethod: 'VNPAY' },
  };
}

function makePrisma(order: unknown) {
  return { order: { findUnique: vi.fn().mockResolvedValue(order) } };
}

describe('renderOrderConfirmation', () => {
  it('renders all required order fields and escapes user-controlled HTML', () => {
    const rendered = renderOrderConfirmation(makeOrder() as never, 'http://localhost:3000/');

    expect(rendered.subject).toContain('ORD-20261119-TEST');
    expect(rendered.html).toContain('ORD-20261119-TEST');
    expect(rendered.html).toContain('Nguyễn Văn A');
    expect(rendered.html).toContain('Số 1 &lt;Ngõ 2&gt;');
    expect(rendered.html).toContain('Áo &amp; Quần &quot;đặc biệt&quot;');
    expect(rendered.html).toContain('>2<');
    expect(rendered.html).toContain('50.000 ₫');
    expect(rendered.html).toContain('17.000 ₫');
    expect(rendered.html).toContain('130.000 ₫');
    expect(rendered.html).toContain('VNPAY');
    expect(rendered.detailUrl).toBe('http://localhost:3000/orders/order-1');
    expect(rendered.html).toContain('/orders/order-1');
    expect(rendered.text).toContain('Số 1 <Ngõ 2>');
  });
});

describe('MailService', () => {
  let sendMail: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    for (const key of SMTP_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    sendMail = vi.fn().mockResolvedValue({ messageId: 'test-message' });
    createTransport.mockReturnValue({ sendMail });
  });

  afterEach(() => {
    for (const key of SMTP_KEYS) {
      const value = savedEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    vi.restoreAllMocks();
  });

  it('logs a structured preview and does not throw when SMTP is unconfigured', async () => {
    const service = new MailService(makePrisma(makeOrder()) as never);
    const log = vi.spyOn((service as unknown as { logger: { log: (...args: unknown[]) => void } }).logger, 'log');

    await expect(service.sendOrderConfirmation('order-1')).resolves.toBeUndefined();

    expect(createTransport).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('ORD-20261119-TEST'));
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('sends text and HTML alternatives through a reusable transporter when configured', async () => {
    process.env.SMTP_HOST = 'smtp.example.test';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_USER = 'sender@example.test';
    process.env.SMTP_PASS = 'placeholder-not-a-real-password';
    process.env.SMTP_FROM = 'NowMall <sender@example.test>';
    process.env.FRONTEND_URL = 'http://localhost:3000';

    const service = new MailService(makePrisma(makeOrder()) as never);
    await service.sendOrderConfirmation('order-1');

    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'smtp.example.test', port: 587, secure: false }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'NowMall <sender@example.test>',
        to: 'buyer@example.test',
        subject: 'Xác nhận đơn hàng ORD-20261119-TEST',
        text: expect.stringContaining('Tổng đã thanh toán'),
        html: expect.stringContaining('/orders/order-1'),
      }),
    );
  });

  it('surfaces SMTP failures to the caller so payment can catch them after commit', async () => {
    process.env.SMTP_HOST = 'smtp.example.test';
    process.env.SMTP_USER = 'sender@example.test';
    process.env.SMTP_PASS = 'placeholder-not-a-real-password';
    sendMail.mockRejectedValueOnce(new Error('smtp unavailable'));

    const service = new MailService(makePrisma(makeOrder()) as never);
    await expect(service.sendOrderConfirmation('order-1')).rejects.toThrow('smtp unavailable');
  });

  it('skips a missing order without throwing', async () => {
    const service = new MailService(makePrisma(null) as never);
    const warn = vi.spyOn((service as unknown as { logger: { warn: (...args: unknown[]) => void } }).logger, 'warn');

    await expect(service.sendOrderConfirmation('missing-order')).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
