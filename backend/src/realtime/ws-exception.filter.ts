import { ArgumentsHost, BadRequestException, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseWsExceptionFilter, WsException } from '@nestjs/websockets';
import { Socket } from 'socket.io';
import { RealtimeError } from './realtime-error.js';

/**
 * Catches every socket error and emits `{ event: 'live:error', code, message }`.
 * Mapping:
 *  - RealtimeError → its own code (no stack leak, no log)
 *  - WsException  → its {code,message}
 *  - HTTP exceptions bubbled from services →
 *    404→NOT_FOUND, 403→FORBIDDEN, 400/422→VALIDATION, 401→UNAUTHORIZED
 *  - class-validator BadRequestException → VALIDATION
 *  - anything else → INTERNAL (logged once with class hint)
 */
@Catch(WsException, RealtimeError, BadRequestException, HttpException, Error)
export class WsExceptionFilter extends BaseWsExceptionFilter {
  private readonly logger = new Logger(WsExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const client = host.switchToWs().getClient<Socket>();
    if (exception instanceof RealtimeError) {
      client.emit('live:error', { code: exception.code, message: exception.message });
      return;
    }
    if (exception instanceof WsException) {
      const raw = exception.getError() as unknown;
      let code = 'ERROR';
      let message = exception.message;
      if (typeof raw === 'object' && raw !== null) {
        const maybe = raw as { code?: string; message?: string };
        code = maybe.code ?? code;
        message = maybe.message ?? message;
      } else if (typeof raw === 'string') {
        message = raw;
      }
      client.emit('live:error', { code, message });
      return;
    }
    if (exception instanceof BadRequestException) {
      const res = exception.getResponse() as unknown;
      const messages: string[] = [];
      if (Array.isArray(res)) {
        for (const item of res as string[]) {
          messages.push(item);
        }
      } else if (typeof res === 'object' && res !== null) {
        const obj = res as { message?: unknown };
        if (Array.isArray(obj.message)) {
          messages.push(...(obj.message as string[]));
        } else if (typeof obj.message === 'string') {
          messages.push(obj.message);
        }
      }
      client.emit('live:error', {
        code: 'VALIDATION',
        message: messages.length > 0 ? messages.join('; ') : exception.message,
      });
      return;
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code =
        status === 404
          ? 'NOT_FOUND'
          : status === 403
            ? 'FORBIDDEN'
            : status === 401
              ? 'UNAUTHORIZED'
              : status === 400 || status === 422
                ? 'VALIDATION'
                : status === 429
                  ? 'RATE_LIMITED'
                  : 'ERROR';
      client.emit('live:error', { code, message: exception.message });
      return;
    }
    this.logger.error(
      `Unhandled socket error [${(exception as Error).name ?? 'Error'}]: ${(exception as Error).message}`,
    );
    client.emit('live:error', { code: 'INTERNAL', message: 'Internal error.' });
  }
}
