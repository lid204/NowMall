import { describe, expect, it, vi } from 'vitest';
import { LivestreamStatusPublisher } from './livestream-status.publisher.js';

describe('LivestreamStatusPublisher', () => {
  it('emits the lifecycle payload to live:{livestreamId}', () => {
    const publisher = new LivestreamStatusPublisher();
    const emit = vi.fn();
    const to = vi.fn(() => ({ emit }));
    publisher.attach({ to } as never);

    const event = {
      livestreamId: 'ls1',
      status: 'LIVE' as const,
      startedAt: '2026-12-06T10:00:00.000Z',
      endedAt: null,
    };
    publisher.publish(event);

    expect(to).toHaveBeenCalledWith('live:ls1');
    expect(emit).toHaveBeenCalledWith('live:status-changed', event);
  });

  it('is a no-op before the gateway attaches a server', () => {
    const publisher = new LivestreamStatusPublisher();
    expect(() =>
      publisher.publish({
        livestreamId: 'ls1',
        status: 'ENDED',
        startedAt: null,
        endedAt: null,
      }),
    ).not.toThrow();
  });

  it('swallows transport errors so committed lifecycle state is never rolled back', () => {
    const publisher = new LivestreamStatusPublisher();
    publisher.attach({
      to: () => {
        throw new Error('socket down');
      },
    } as never);
    expect(() =>
      publisher.publish({
        livestreamId: 'ls1',
        status: 'ENDED',
        startedAt: null,
        endedAt: null,
      }),
    ).not.toThrow();
  });
});
