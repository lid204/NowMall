import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { EFFECTIVE_RETURN_STATUSES } from '../returns/return-policy.js';
import { OrdersService } from './orders.service.js';

/** Auto-completes delivered orders after the buyer's 3-day return window. */
@Injectable()
export class OrdersCompletionScheduler {
  private readonly logger = new Logger(OrdersCompletionScheduler.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
  ) {}

  @Cron(CronExpression.EVERY_30_MINUTES)
  async completeExpiredDeliveries(): Promise<void> {
    if (this.running) {
      this.logger.warn('Auto-complete skipped: previous run is still active');
      return;
    }
    this.running = true;
    try {
      const deadline = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
      const rows = await this.prisma.order.findMany({
        where: {
          status: 'DELIVERED',
          OR: [
            { deliveredAt: { lte: deadline } },
            { deliveredAt: null, updatedAt: { lte: deadline } },
          ],
          returns: {
            none: { status: { in: [...EFFECTIVE_RETURN_STATUSES] } },
          },
        },
        select: { id: true },
        take: 500,
        orderBy: { updatedAt: 'asc' },
      });
      let completed = 0;
      let failed = 0;
      for (const row of rows) {
        try {
          await this.orders.completeOrder(row.id, 'SYSTEM_AUTO_COMPLETE');
          completed += 1;
        } catch (error) {
          if (
            error instanceof ConflictException &&
            String(error.message).includes('yêu cầu trả hàng còn hiệu lực')
          ) {
            // A return may have been created after the scan but before the row
            // lock. This is an expected race and is intentionally skipped.
            continue;
          }
          failed += 1;
          // Per-order isolation: a single malformed legacy row must not stop
          // other eligible orders from being completed.
          this.logger.error(`Auto-complete failed for order ${row.id}`, error instanceof Error ? error.stack : String(error));
        }
      }
      if (rows.length > 0) {
        this.logger.log(`Auto-complete run: scanned=${rows.length}, completed=${completed}, failed=${failed}`);
      }
    } catch (error) {
      this.logger.error('Auto-complete scan failed', error instanceof Error ? error.stack : String(error));
    } finally {
      this.running = false;
    }
  }
}
