import { BadRequestException } from '@nestjs/common';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parse a seller-supplied delivery estimate. Date-only values are interpreted
 * as the end of that local calendar day so choosing "today" does not become a
 * past timestamp at local midnight.
 */
export function parseEstimatedDelivery(
  value: string | Date | null | undefined,
  now: Date = new Date(),
): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;

  const normalizedValue = typeof value === 'string' ? value.trim() : value;
  if (normalizedValue === '') {
    throw new BadRequestException('Ngày giao dự kiến không hợp lệ.');
  }

  let date: Date;
  if (normalizedValue instanceof Date) {
    date = new Date(normalizedValue.getTime());
  } else if (DATE_ONLY.test(normalizedValue)) {
    const [year, month, day] = normalizedValue.split('-').map(Number);
    date = new Date(year, month - 1, day, 23, 59, 59, 999);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      throw new BadRequestException('Ngày giao dự kiến không hợp lệ.');
    }
  } else {
    date = new Date(normalizedValue);
  }

  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException('Ngày giao dự kiến không hợp lệ.');
  }
  if (date.getTime() < now.getTime()) {
    throw new BadRequestException(
      'Ngày giao dự kiến không được ở trong quá khứ.',
    );
  }
  return date;
}

export function assertEstimatedDeliveryAfterPacked(
  estimatedDelivery: Date | null | undefined,
  packedAt: Date | null,
): void {
  if (estimatedDelivery == null) return;
  if (packedAt == null) {
    throw new BadRequestException(
      'Không tìm thấy thời điểm đơn hàng được đóng gói.',
    );
  }
  if (estimatedDelivery.getTime() < packedAt.getTime()) {
    throw new BadRequestException(
      'Ngày giao dự kiến phải bằng hoặc sau thời điểm đơn hàng được đóng gói.',
    );
  }
}
