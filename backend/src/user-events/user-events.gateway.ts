import { Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import type { AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { TokenService } from '../auth/token.service.js';
import { resolveCorsOrigins } from '../config/cors-origin.js';

export type UserEventsSocket = Socket & {
  data: { user?: AuthUserPayload };
};

@WebSocketGateway({
  namespace: '/events',
  cors: {
    origin: resolveCorsOrigins(),
    credentials: true,
  },
})
export class UserEventsGateway implements OnGatewayConnection {
  private readonly logger = new Logger(UserEventsGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(private readonly tokenService: TokenService) {}

  async handleConnection(client: UserEventsSocket): Promise<void> {
    const token = (client.handshake as { auth?: { token?: string } }).auth
      ?.token;
    if (token == null || token === '') {
      client.emit('events:error', {
        code: 'UNAUTHORIZED',
        message: 'Missing auth token.',
      });
      client.disconnect(true);
      return;
    }

    try {
      const payload = this.tokenService.verifyAccessToken(token);
      const user: AuthUserPayload = {
        userId: payload.sub,
        email: payload.email,
        role: payload.role,
      };
      client.data.user = user;
      await client.join(`user:${user.userId}`);
      await client.join(`role:${user.role}`);
    } catch {
      this.logger.warn(`Rejected unauthenticated events socket ${client.id}`);
      client.emit('events:error', {
        code: 'UNAUTHORIZED',
        message: 'Invalid or expired token.',
      });
      client.disconnect(true);
    }
  }
}
