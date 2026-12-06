import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';
import { liveRoomName } from './realtime.constants.js';
import type { LivestreamStatusChangedEvent } from './livestream-status.types.js';

/**
 * Bridges committed livestream lifecycle mutations to the /live namespace.
 * Delivery is best-effort: socket failures must not undo durable MySQL state.
 */
@Injectable()
export class LivestreamStatusPublisher {
  private readonly logger = new Logger(LivestreamStatusPublisher.name);
  private server: Server | null = null;

  attach(server: Server): void {
    this.server = server;
  }

  publish(event: LivestreamStatusChangedEvent): void {
    try {
      this.server
        ?.to(liveRoomName(event.livestreamId))
        .emit('live:status-changed', event);
    } catch (error) {
      this.logger.warn(
        `Realtime livestream status emit failed for ${event.livestreamId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
