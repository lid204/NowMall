import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import { Socket } from 'socket.io';
import { TokenService } from '../auth/token.service.js';
import type { AuthUserPayload } from '../auth/decorators/current-user.decorator.js';

/** WS handshake guard: token only via handshake.auth.token, never query. */
@Injectable()
export class WsJwtGuard implements CanActivate {
  constructor(private readonly tokenService: TokenService) {}

  canActivate(context: ExecutionContext): boolean {
    type Handshaking = Socket & { handshake: { auth?: { token?: string } } };
    const client = context.switchToWs().getClient<Handshaking>();
    const token: string | undefined = client.handshake?.auth?.token;
    if (token == null || token === '') {
      throw new WsException({ code: 'UNAUTHORIZED', message: 'Missing auth token.' });
    }
    try {
      const payload = this.tokenService.verifyAccessToken(token);
      // Persist for the whole socket lifetime; every handler reads from here.
      (client.data as { user?: AuthUserPayload }).user = {
        userId: payload.sub,
        email: payload.email,
        role: payload.role,
      };
      return true;
    } catch {
      throw new WsException({ code: 'UNAUTHORIZED', message: 'Invalid or expired token.' });
    }
  }
}
