import { describe, expect, it } from 'vitest';
import { slugifyVi, uniqueSlug } from './slug.js';

describe('slugifyVi', () => {
  it('converts Vietnamese text to URL slug', () => {
    expect(slugifyVi('Điện thoại Samsung')).toBe('dien-thoai-samsung');
    expect(slugifyVi('  Áo thun cotton! ')).toBe('ao-thun-cotton');
    expect(slugifyVi('Máy tính xách tay')).toBe('may-tinh-xach-tay');
  });

  it('collapses separators and trims edges', () => {
    expect(slugifyVi('--Hello--World--')).toBe('hello-world');
    expect(slugifyVi('!!!')).toBe('');
  });
});

describe('uniqueSlug', () => {
  it('returns base when free', async () => {
    const slug = await uniqueSlug('Tech Store', async () => false);
    expect(slug).toBe('tech-store');
  });

  it('appends -2 on collision', async () => {
    const slug = await uniqueSlug('Tech Store', async (s) => s === 'tech-store');
    expect(slug).toBe('tech-store-2');
  });
});
