/**
 * Slug utilities — Vietnamese-friendly, collision-safe.
 * "Điện thoại Samsung" → "dien-thoai-samsung"
 */
export function slugifyVi(input: string): string {
  const normalized = input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase();
  return normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 200);
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 8);
}

/**
 * Try `base`, then `base-2..base-20`, then `base-<random6>`.
 * `exists` checks DB collision for a candidate slug.
 */
export async function uniqueSlug(
  base: string,
  exists: (slug: string) => Promise<boolean>,
): Promise<string> {
  const clean = slugifyVi(base) || 'item';
  if (!(await exists(clean))) return clean;
  for (let i = 2; i <= 20; i += 1) {
    const candidate = `${clean}-${i}`;
    if (!(await exists(candidate))) return candidate;
  }
  return `${clean}-${randomSuffix()}`;
}
