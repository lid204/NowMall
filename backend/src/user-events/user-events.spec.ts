import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TokenService } from '../auth/token.service.js';
import { UserEventsGateway } from './user-events.gateway.js';
import { UserEventsPublisher } from './user-events.publisher.js';

function makeClient(token: string | null = 'jwt') {
  return {
    id: 'socket-1',
    handshake: { auth: token == null ? {} : { token } },
    data: {} as Record<string, unknown>,
    emit: vi.fn(),
    disconnect: vi.fn(),
    join: vi.fn().mockResolvedValue(undefined),
  };
}

describe('UserEventsGateway', () => {
  const tokenService = {
    verifyAccessToken: vi.fn(() => ({
      sub: 'buyer-1',
      email: 'buyer@example.test',
      role: 'USER',
    })),
  };
  let gateway: UserEventsGateway;

  beforeEach(() => {
    vi.clearAllMocks();
    tokenService.verifyAccessToken.mockReturnValue({
      sub: 'buyer-1',
      email: 'buyer@example.test',
      role: 'USER',
    });
    gateway = new UserEventsGateway(
      tokenService as unknown as TokenService,
    );
  });

  it('authenticates from handshake auth and joins only server-derived rooms', async () => {
    const client = makeClient();

    await gateway.handleConnection(client as never);

    expect(client.data.user).toEqual({
      userId: 'buyer-1',
      email: 'buyer@example.test',
      role: 'USER',
    });
    expect(client.join).toHaveBeenNthCalledWith(1, 'user:buyer-1');
    expect(client.join).toHaveBeenNthCalledWith(2, 'role:USER');
    expect(client.join).toHaveBeenCalledTimes(2);
    expect(client.disconnect).not.toHaveBeenCalled();
  });

  it('rejects a connection without a token', async () => {
    const client = makeClient(null);

    await gateway.handleConnection(client as never);

    expect(client.emit).toHaveBeenCalledWith('events:error', {
      code: 'UNAUTHORIZED',
      message: 'Missing auth token.',
    });
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.join).not.toHaveBeenCalled();
  });

  it('rejects an invalid token without joining rooms', async () => {
    tokenService.verifyAccessToken.mockImplementationOnce(() => {
      throw new Error('expired');
    });
    const client = makeClient();

    await gateway.handleConnection(client as never);

    expect(client.emit).toHaveBeenCalledWith('events:error', {
      code: 'UNAUTHORIZED',
      message: 'Invalid or expired token.',
    });
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.join).not.toHaveBeenCalled();
  });
});

describe('UserEventsPublisher', () => {
  const emit = vi.fn();
  const to = vi.fn(() => ({ emit }));
  let publisher: UserEventsPublisher;

  beforeEach(() => {
    vi.clearAllMocks();
    publisher = new UserEventsPublisher({ server: { to } } as never);
  });

  it('emits order updates only to the target user room', () => {
    const event = {
      orderId: 'order-1',
      status: 'DELIVERED' as const,
      occurredAt: '2026-12-05T00:00:00.000Z',
    };

    publisher.publishOrderUpdated('buyer-1', event);

    expect(to).toHaveBeenCalledWith('user:buyer-1');
    expect(emit).toHaveBeenCalledWith('order:updated', event);
  });

  it('emits livestream notifications only to explicitly supplied roles', () => {
    const event = {
      notificationId: 'notification-1',
      notificationType: 'PROMO' as const,
      link: '/livestreams/live-1',
      occurredAt: '2026-12-05T00:00:00.000Z',
    };

    publisher.publishRoleNotification(['USER', 'SELLER'], event);

    expect(to).toHaveBeenCalledWith('role:USER');
    expect(to).toHaveBeenCalledWith('role:SELLER');
    expect(to).not.toHaveBeenCalledWith('role:ADMIN');
    expect(emit).toHaveBeenCalledTimes(2);
  });

  it('does not surface socket delivery failures to committed business flows', () => {
    to.mockImplementationOnce(() => {
      throw new Error('socket unavailable');
    });

    expect(() =>
      publisher.publishNotificationCreated('buyer-1', {
        notificationId: 'notification-1',
        notificationType: 'ORDER',
        link: '/orders/order-1',
        occurredAt: '2026-12-05T00:00:00.000Z',
      }),
    ).not.toThrow();
  });
});
