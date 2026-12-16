import { describe, expect, it, vi } from 'vitest';
import { ProductPricingPublisher } from './product-pricing-publisher.js';

describe('ProductPricingPublisher', () => {
  it('emits pricing updates only to the corresponding live room', () => {
    const emit = vi.fn();
    const to = vi.fn(() => ({ emit }));
    const publisher = new ProductPricingPublisher();
    publisher.attach({ to } as never);
    publisher.publish([
      {
        livestreamId: 'ls1',
        products: [
          {
            productId: 'p1',
            price: '100000.00',
            discountPercent: 20,
            discountEndsAt: null,
            finalPrice: '80000.00',
          },
        ],
      },
    ]);
    expect(to).toHaveBeenCalledWith('live:ls1');
    expect(emit).toHaveBeenCalledWith('live:product-pricing-updated', expect.any(Object));
  });

  it('is a safe no-op before attach and when an emit throws', () => {
    const publisher = new ProductPricingPublisher();
    publisher.publish([{ livestreamId: 'ls1', products: [] }]);
    publisher.attach({
      to: () => ({
        emit: () => {
          throw new Error('socket down');
        },
      }),
    } as never);
    expect(() =>
      publisher.publish([
        {
          livestreamId: 'ls1',
          products: [
            {
              productId: 'p1',
              price: '100.00',
              discountPercent: 0,
              discountEndsAt: null,
              finalPrice: '100.00',
            },
          ],
        },
      ]),
    ).not.toThrow();
  });
});
