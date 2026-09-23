import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const connectionString = process.env.DATABASE_URL;
if (connectionString == null || connectionString === '') {
  throw new Error('DATABASE_URL is not set');
}
const adapter = new PrismaMariaDb(connectionString);
const prisma = new PrismaClient({ adapter });

async function main() {
  // --- ADMIN (Phase 2 — keep unchanged) ---
  const email = (process.env.ADMIN_EMAIL ?? '').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD ?? '';
  const fullName = (process.env.ADMIN_FULL_NAME ?? 'NowMall Administrator').trim();

  if (email === '' || password === '') {
    console.warn('Seed skipped: ADMIN_EMAIL and ADMIN_PASSWORD must be set in env.');
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const admin = await prisma.user.upsert({
    where: { email },
    update: {
      fullName,
      role: 'ADMIN',
      isActive: true,
    },
    create: {
      email,
      passwordHash,
      fullName,
      role: 'ADMIN',
      isActive: true,
    },
  });

  console.log(`Seed: admin upserted — email=${admin.email} role=${admin.role}`);

  // --- Categories (Phase 3) — idempotent by slug ---
  const categories = [
    { name: 'Điện thoại', slug: 'dien-thoai', description: 'Điện thoại và phụ kiện' },
    { name: 'Laptop', slug: 'laptop', description: 'Máy tính xách tay' },
    { name: 'Thời trang', slug: 'thoi-trang', description: 'Quần áo, giày dép' },
    { name: 'Gia dụng', slug: 'gia-dung', description: 'Đồ gia dụng' },
    { name: 'Mỹ phẩm', slug: 'my-pham', description: 'Mỹ phẩm chăm sóc' },
  ];
  for (const c of categories) {
    await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name, description: c.description, status: 'ACTIVE' },
      create: { ...c, status: 'ACTIVE' },
    });
  }
  console.log(`Seed: ${categories.length} categories upserted`);

  // --- Sellers + Shops (Phase 3) — password from env, hash before store ---
  const sellerSpecs = [
    {
      emailEnv: 'SELLER_EMAIL',
      passwordEnv: 'SELLER_PASSWORD',
      nameEnv: 'SELLER_FULL_NAME',
      defaultName: 'Seller One',
      shop: {
        name: 'Tech Shop',
        slug: 'tech-shop',
        description: 'Công nghệ chính hãng',
        logo: 'https://picsum.photos/seed/techshop/200/200',
      },
      products: [
        {
          name: 'iPhone 15 Pro',
          slug: 'iphone-15-pro',
          description: 'Apple iPhone 15 Pro 256GB',
          price: '25990000',
          categorySlug: 'dien-thoai',
          quantity: 50,
          images: ['https://picsum.photos/seed/iphone15/800/800'],
        },
        {
          name: 'MacBook Air M3',
          slug: 'macbook-air-m3',
          description: 'MacBook Air 13-inch M3',
          price: '27990000',
          categorySlug: 'laptop',
          quantity: 30,
          images: ['https://picsum.photos/seed/macbook/800/800'],
        },
      ],
    },
    {
      emailEnv: 'SELLER2_EMAIL',
      passwordEnv: 'SELLER2_PASSWORD',
      nameEnv: 'SELLER2_FULL_NAME',
      defaultName: 'Seller Two',
      shop: {
        name: 'Fashion House',
        slug: 'fashion-house',
        description: 'Thời trang nam nữ',
        logo: 'https://picsum.photos/seed/fashion/200/200',
      },
      products: [
        {
          name: 'Áo thun cotton',
          slug: 'ao-thun-cotton',
          description: 'Áo thun cotton 100%',
          price: '199000',
          categorySlug: 'thoi-trang',
          quantity: 200,
          images: ['https://picsum.photos/seed/aothun/800/800'],
        },
      ],
    },
  ];

  for (const spec of sellerSpecs) {
    const sellerEmail = (process.env[spec.emailEnv] ?? '').toLowerCase().trim();
    const sellerPassword = process.env[spec.passwordEnv] ?? '';
    if (sellerEmail === '' || sellerPassword === '') {
      console.warn(`Seed: skip seller (${spec.emailEnv}/${spec.passwordEnv} not set)`);
      continue;
    }
    const sellerName = (process.env[spec.nameEnv] ?? spec.defaultName).trim();
    const sellerHash = await bcrypt.hash(sellerPassword, 10);
    const seller = await prisma.user.upsert({
      where: { email: sellerEmail },
      update: { fullName: sellerName, role: 'SELLER', isActive: true },
      create: {
        email: sellerEmail,
        passwordHash: sellerHash,
        fullName: sellerName,
        role: 'SELLER',
        isActive: true,
      },
    });

    const shop = await prisma.shop.upsert({
      where: { ownerId: seller.id },
      update: {
        name: spec.shop.name,
        slug: spec.shop.slug,
        description: spec.shop.description,
        logo: spec.shop.logo,
        status: 'ACTIVE',
      },
      create: {
        ownerId: seller.id,
        name: spec.shop.name,
        slug: spec.shop.slug,
        description: spec.shop.description,
        logo: spec.shop.logo,
        status: 'ACTIVE',
      },
    });

    for (const p of spec.products) {
      const category = await prisma.category.findUnique({ where: { slug: p.categorySlug } });
      if (category == null) {
        console.warn(`Seed: category ${p.categorySlug} missing, skip product ${p.slug}`);
        continue;
      }
      const product = await prisma.product.upsert({
        where: { slug: p.slug },
        update: {
          name: p.name,
          description: p.description,
          price: p.price,
          categoryId: category.id,
          status: 'ACTIVE',
          shopId: shop.id,
        },
        create: {
          shopId: shop.id,
          categoryId: category.id,
          name: p.name,
          slug: p.slug,
          description: p.description,
          price: p.price,
          status: 'ACTIVE',
        },
      });
      await prisma.inventory.upsert({
        where: { productId: product.id },
        update: { quantity: p.quantity },
        create: { productId: product.id, quantity: p.quantity, reservedQuantity: 0 },
      });
      // Reset images idempotently
      await prisma.productImage.deleteMany({ where: { productId: product.id } });
      for (let i = 0; i < p.images.length; i += 1) {
        await prisma.productImage.create({
          data: {
            productId: product.id,
            imageUrl: p.images[i],
            sortOrder: i,
            isPrimary: i === 0,
          },
        });
      }
    }
    console.log(`Seed: seller=${seller.email} shop=${shop.slug} products=${spec.products.length}`);
  }
}

await main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
