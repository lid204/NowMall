import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';

const connectionString = process.env.DATABASE_URL;
if (connectionString == null || connectionString === '') {
  throw new Error('DATABASE_URL is not set');
}

const adapter = new PrismaMariaDb(connectionString);
const prisma = new PrismaClient({ adapter });

/**
 * Idempotent cleanup of duplicate/empty categories.
 *
 * - Moves every product from `dien-thoai` -> `dien-thoai-tablet`
 *   and from `thoi-trang` -> `thoi-trang-the-thao` (categoryId only).
 * - Deletes a category only when its slug is in DELETE_SLUGS and it has
 *   0 products and no other foreign-key dependents.
 * - Never deletes Product or Order rows and never touches protected categories.
 */

const MOVES: Array<{ fromSlug: string; toSlug: string }> = [
  { fromSlug: 'dien-thoai', toSlug: 'dien-thoai-tablet' },
  { fromSlug: 'thoi-trang', toSlug: 'thoi-trang-the-thao' },
];

const DELETE_SLUGS = [
  'gia-dung',
  'my-pham',
  'trang-tri',
  'dien-thoai',
  'thoi-trang',
];

// Categories that this script must never modify or delete.
const PROTECTED_SLUGS = [
  'laptop',
  'do-gia-dung',
  'my-pham-nuoc-hoa',
  'giay-dep-the-thao',
  'dien-thoai-tablet',
  'thoi-trang-the-thao',
];

async function main() {
  for (const slug of DELETE_SLUGS) {
    if (PROTECTED_SLUGS.includes(slug)) {
      throw new Error(`Refusing to delete protected category slug: ${slug}`);
    }
  }

  console.log('Bắt đầu dọn danh mục trùng/trống (idempotent, chỉ đọc/ghi categories + products.categoryId).\n');

  // 1. Move products between duplicate categories.
  for (const { fromSlug, toSlug } of MOVES) {
    const from = await prisma.category.findUnique({ where: { slug: fromSlug } });
    if (from == null) {
      console.log(`- [bỏ qua] Không tìm thấy danh mục nguồn "${fromSlug}" (có thể đã dọn trước đó).`);
      continue;
    }
    const to = await prisma.category.findUnique({ where: { slug: toSlug } });
    if (to == null) {
      console.log(`- [bỏ qua] Không tìm thấy danh mục đích "${toSlug}", giữ nguyên "${fromSlug}".`);
      continue;
    }
    const moved = await prisma.product.updateMany({
      where: { categoryId: from.id },
      data: { categoryId: to.id },
    });
    console.log(`- Chuyển ${moved.count} sản phẩm từ "${fromSlug}" sang "${toSlug}".`);
  }

  // 2. Delete empty duplicate/orphan categories only.
  for (const slug of DELETE_SLUGS) {
    const category = await prisma.category.findUnique({
      where: { slug },
      include: { _count: { select: { products: true } } },
    });
    if (category == null) {
      console.log(`- [bỏ qua] Danh mục "${slug}" không còn tồn tại.`);
      continue;
    }
    if (category._count.products > 0) {
      console.log(`- [giữ lại] Danh mục "${slug}" còn ${category._count.products} sản phẩm, không xóa.`);
      continue;
    }
    try {
      await prisma.category.delete({ where: { id: category.id } });
      console.log(`- Đã xóa danh mục rỗng "${slug}" (id: ${category.id}).`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(`- [giữ lại] Không xóa được "${slug}" (có thể còn ràng buộc khóa ngoại): ${message}`);
    }
  }

  // 3. Report remaining categories with product counts.
  const remaining = await prisma.category.findMany({
    orderBy: [{ name: 'asc' }],
    include: { _count: { select: { products: true } } },
  });

  console.log('\nDanh mục còn lại sau khi dọn:');
  console.log('Tên | Slug | Số sản phẩm | Trạng thái');
  console.log('---|---|---|---');
  for (const category of remaining) {
    console.log(`${category.name} | ${category.slug} | ${category._count.products} | ${category.status}`);
  }
  console.log(`\nTổng còn ${remaining.length} danh mục, ${remaining.reduce((sum, c) => sum + c._count.products, 0)} sản phẩm.`);
}

main()
  .catch((error: unknown) => {
    console.error('Lỗi khi dọn danh mục:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
