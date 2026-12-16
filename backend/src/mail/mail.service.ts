import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import nodemailer, { type Transporter } from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service.js';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function money(value: Prisma.Decimal | string | number | null | undefined): string {
  const number = Number(value ?? 0);
  return `${new Intl.NumberFormat('vi-VN').format(Number.isFinite(number) ? number : 0)} ₫`;
}

type AddressSnapshot = {
  receiverName?: string;
  phoneNumber?: string;
  streetAddress?: string;
  ward?: string;
  district?: string;
  province?: string;
};

export type OrderConfirmationData = Prisma.OrderGetPayload<{
  include: {
    user: { select: { fullName: true; email: true } };
    items: true;
    payment: { select: { paymentMethod: true } };
  };
}>;

export function renderOrderConfirmation(order: OrderConfirmationData, frontendUrl: string) {
  const address = (order.shippingAddressSnapshot ?? {}) as AddressSnapshot;
  const addressText = [
    address.receiverName,
    address.phoneNumber,
    address.streetAddress,
    address.ward,
    address.district,
    address.province,
  ]
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .join(', ');
  const discount = new Prisma.Decimal(order.sellerDiscountAmount ?? 0)
    .plus(order.adminDiscountAmount ?? 0)
    .plus(order.shippingDiscountAmount ?? 0);
  const detailUrl = `${frontendUrl.replace(/\/$/, '')}/orders/${encodeURIComponent(order.id)}`;
  const itemRows = order.items
    .map(
      (item) => `<tr>
        <td style="padding:10px 8px;border-bottom:1px solid #e4e4e7">${escapeHtml(item.productName)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e4e4e7;text-align:center">${item.quantity}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e4e4e7;text-align:right">${escapeHtml(money(item.unitPrice))}</td>
      </tr>`,
    )
    .join('');
  const itemText = order.items
    .map((item) => `- ${item.productName} x${item.quantity}: ${money(item.unitPrice)}`)
    .join('\n');

  const subject = `Xác nhận đơn hàng ${order.orderCode}`;
  const text = `${subject}\n\nKhách hàng: ${order.user.fullName}\nĐịa chỉ giao hàng: ${addressText || 'Chưa cung cấp'}\n\n${itemText}\n\nGiảm giá: ${money(discount)}\nTổng đã thanh toán: ${money(order.customerPaidAmount ?? order.totalAmount)}\nPhương thức: ${order.payment.paymentMethod}\n\nXem chi tiết: ${detailUrl}`;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,sans-serif;color:#18181b">
    <div style="max-width:640px;margin:0 auto;padding:24px 12px">
      <div style="background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e4e4e7">
        <div style="background:#18181b;color:#fff;padding:24px"><h1 style="margin:0;font-size:22px">Đặt hàng thành công</h1><p style="margin:8px 0 0">${escapeHtml(order.orderCode)}</p></div>
        <div style="padding:24px">
          <p>Xin chào <strong>${escapeHtml(order.user.fullName)}</strong>,</p>
          <p>NowMall đã nhận thanh toán và đang chuyển đơn hàng đến shop xử lý.</p>
          <h2 style="font-size:16px;margin-top:24px">Địa chỉ giao hàng</h2><p>${escapeHtml(addressText || 'Chưa cung cấp')}</p>
          <table role="presentation" style="width:100%;border-collapse:collapse;margin-top:18px"><thead><tr><th style="padding:8px;text-align:left">Sản phẩm</th><th style="padding:8px">SL</th><th style="padding:8px;text-align:right">Đơn giá</th></tr></thead><tbody>${itemRows}</tbody></table>
          <div style="margin-top:18px;text-align:right;line-height:1.8"><div>Giảm giá: <strong>${escapeHtml(money(discount))}</strong></div><div>Tổng đã thanh toán: <strong>${escapeHtml(money(order.customerPaidAmount ?? order.totalAmount))}</strong></div><div>Phương thức: <strong>${escapeHtml(order.payment.paymentMethod)}</strong></div></div>
          <p style="margin:28px 0 8px;text-align:center"><a href="${escapeHtml(detailUrl)}" style="display:inline-block;background:#18181b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:700">Xem chi tiết đơn hàng</a></p>
        </div>
      </div>
    </div>
  </body></html>`;
  return { subject, text, html, detailUrl };
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;
  private readonly frontendUrl: string;

  constructor(private readonly prisma: PrismaService) {
    const host = process.env.SMTP_HOST?.trim();
    const port = Number(process.env.SMTP_PORT ?? 587);
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS;
    this.from = process.env.SMTP_FROM?.trim() || user || 'NowMall <no-reply@localhost>';
    this.frontendUrl = process.env.FRONTEND_URL?.trim() || 'http://localhost:3000';
    this.transporter = host && user && pass
      ? nodemailer.createTransport({
          host,
          port: Number.isFinite(port) ? port : 587,
          secure: port === 465,
          auth: { user, pass },
        })
      : null;
  }

  async sendOrderConfirmation(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        user: { select: { fullName: true, email: true } },
        items: true,
        payment: { select: { paymentMethod: true } },
      },
    });
    if (order == null) {
      this.logger.warn(`Order confirmation skipped: order ${orderId} was not found`);
      return;
    }
    const rendered = renderOrderConfirmation(order, this.frontendUrl);
    if (this.transporter == null) {
      this.logger.log(`SMTP chưa cấu hình — email preview:\nTo: ${order.user.email}\nSubject: ${rendered.subject}\n${rendered.text}`);
      return;
    }
    await this.transporter.sendMail({
      from: this.from,
      to: order.user.email,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });
  }

  /** True only when a real SMTP transporter was created from the env config. */
  isConfigured(): boolean {
    return this.transporter != null;
  }

  /** SMTP_STRICT=true forbids falling back to API devOtp when SMTP is absent. */
  isStrictDeliveryRequired(): boolean {
    return process.env.SMTP_STRICT?.trim().toLowerCase() === 'true';
  }

  /**
   * Password-recovery OTP email. Unlike order mail previews, this method never
   * logs the OTP: when SMTP is absent the caller handles the non-strict demo
   * fallback itself.
   */
  async sendPasswordResetOtp(
    to: string,
    otp: string,
    expiresInMinutes = 10,
  ): Promise<void> {
    const safeOtp = escapeHtml(otp);
    const subject = 'Mã xác nhận đặt lại mật khẩu NowMall';
    const text = `Xin chào,\n\nMã xác nhận đặt lại mật khẩu NowMall của bạn là: ${otp}\nMã có hiệu lực trong ${expiresInMinutes} phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.\n\nNowMall`;
    const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,sans-serif;color:#18181b">
      <div style="max-width:520px;margin:0 auto;padding:24px 12px">
        <div style="background:#fff;border-radius:16px;border:1px solid #e4e4e7;padding:24px">
          <h1 style="margin:0 0 12px;font-size:20px">Đặt lại mật khẩu NowMall</h1>
          <p style="margin:0 0 16px;line-height:1.6">Mã xác nhận của bạn là:</p>
          <p style="margin:0 0 16px;font-size:28px;font-weight:700;letter-spacing:6px;text-align:center">${safeOtp}</p>
          <p style="margin:0;line-height:1.6">Mã có hiệu lực trong <strong>${Number(expiresInMinutes)} phút</strong>. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.</p>
        </div>
      </div>
    </body></html>`;
    if (this.transporter == null) {
      throw new Error('SMTP is not configured');
    }
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject,
      text,
      html,
    });
  }
}
