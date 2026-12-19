import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
import { randomInt } from 'node:crypto';

const connectionString = process.env.DATABASE_URL;
if (connectionString == null || connectionString === '') {
  throw new Error('DATABASE_URL is not set');
}

const adapter = new PrismaMariaDb(connectionString);
const prisma = new PrismaClient({ adapter });

type ProductSeed = {
  name: string;
  price: number;
  description: string;
  discountPercent?: number;
  plus7Days?: boolean;
};

type SellerSeed = {
  email: string;
  shopName: string;
  shopDescription: string;
  shopSlug: string;
  categoryName: string;
  products: ProductSeed[];
};

const CATEGORIES: { name: string; slug: string }[] = [
  { name: 'Thời trang thể thao', slug: 'thoi-trang-the-thao' },
  { name: 'Giày dép thể thao', slug: 'giay-dep-the-thao' },
  { name: 'Điện thoại & Tablet', slug: 'dien-thoai-tablet' },
  { name: 'Laptop', slug: 'laptop' },
  { name: 'Đồ gia dụng', slug: 'do-gia-dung' },
  { name: 'Mỹ phẩm & Nước hoa', slug: 'my-pham-nuoc-hoa' },
];

const SELLERS: SellerSeed[] = [
  {
    email: 'seller1@gmail.com',
    shopName: 'Nike Vietnam Store',
    shopDescription: 'Thời trang và trang phục thể thao chính hãng Nike.',
    shopSlug: 'nike-vietnam-store',
    categoryName: 'Thời trang thể thao',
    products: [
      {
        name: 'Áo thun Nike Sportswear T-Shirt (Đen)',
        price: 1019000,
        discountPercent: 20,
        plus7Days: true,
        description: 'Áo thun thể thao nam với chất liệu cotton mềm mại, thiết kế đen tối giản dễ phối đồ.',
      },
      {
        name: "Áo thun chạy bộ Nike Pro Men's Dri-FIT Tight Short-Sleeve",
        price: 659000,
        description: 'Áo thun chạy bộ ôm sát với công nghệ Dri-FIT giúp thoát mồ hôi nhanh khi vận động.',
      },
      {
        name: "Áo tập Nike Pro Training Men's Dri-FIT Short-Sleeve Top",
        price: 1019000,
        description: 'Áo tập ngắn tay Nike Pro co giãn linh hoạt, mang lại cảm giác thoải mái trong mỗi buổi tập.',
      },
      {
        name: "Áo tay dài Nike Pro Men's Dri-FIT Tight Long-Sleeve",
        price: 819000,
        description: 'Áo tay dài ôm sát giữ ấm nhẹ và hỗ trợ thoáng khí cho các buổi luyện tập cường độ cao.',
      },
      {
        name: "Quần short tập Nike Pro Men's Dri-FIT Fitness Shorts",
        price: 659000,
        description: 'Quần short tập luyện co giãn, nhẹ và thoáng khí, phù hợp cho gym và chạy bộ.',
      },
    ],
  },
  {
    email: 'seller2@gmail.com',
    shopName: 'adidas Vietnam Store',
    shopDescription: 'Giày chạy bộ và sneaker thời trang adidas.',
    shopSlug: 'adidas-vietnam-store',
    categoryName: 'Giày dép thể thao',
    products: [
      {
        name: 'Giày sneaker adidas Samba OG',
        price: 2900000,
        description: 'Giày sneaker adidas Samba OG với thiết kế cổ điển, dễ phối cùng nhiều phong cách.',
      },
      {
        name: 'Giày sneaker adidas Superstar II',
        price: 2800000,
        description: 'Giày sneaker adidas Superstar II mang phong cách retro với các chi tiết đặc trưng của adidas.',
      },
      {
        name: 'Giày chạy bộ adidas Adizero EVO SL',
        price: 4000000,
        description: 'Giày chạy bộ adidas Adizero EVO SL nhẹ, đàn hồi tốt cho những buổi chạy đường dài.',
      },
      {
        name: 'Giày chạy bộ adidas Runfalcon 5',
        price: 1800000,
        discountPercent: 15,
        description: 'Giày chạy bộ adidas Runfalcon 5 êm chân, bền bỉ và phù hợp cho luyện tập hằng ngày.',
      },
      {
        name: 'Giày thể thao adidas VL Court 3.0',
        price: 1800000,
        description: 'Giày thể thao adidas VL Court 3.0 với thiết kế tối giản, năng động cho mọi hoạt động.',
      },
    ],
  },
  {
    email: 'seller3@gmail.com',
    shopName: 'Apple Mobile Store',
    shopDescription: 'Chuyên điện thoại iPhone và máy tính bảng iPad.',
    shopSlug: 'apple-mobile-store',
    categoryName: 'Điện thoại & Tablet',
    products: [
      {
        name: 'Apple iPhone 18 Pro 256GB Đen',
        price: 38999000,
        description: 'Apple iPhone 18 Pro 256GB màu Đen với hiệu năng mạnh mẽ và cụm camera chuyên nghiệp.',
      },
      {
        name: 'Apple iPhone 18 Pro 512GB',
        price: 45499000,
        description: 'Apple iPhone 18 Pro 512GB mang lại không gian lưu trữ rộng rãi cho công việc và giải trí.',
      },
      {
        name: 'Apple iPhone 18 Pro 1TB',
        price: 58499000,
        description: 'Apple iPhone 18 Pro 1TB dung lượng lớn, đáp ứng nhu cầu lưu trữ hình ảnh và video chất lượng cao.',
      },
      {
        name: 'Apple iPhone 17 Pro 512GB',
        price: 38490000,
        description: 'Apple iPhone 17 Pro 512GB với thiết kế cao cấp, màn hình sắc nét và hiệu năng ổn định.',
      },
      {
        name: 'Apple iPad Air 11 inch M4 WiFi 128GB',
        price: 18500000,
        description: 'Apple iPad Air 11 inch M4 WiFi 128GB mỏng nhẹ, mạnh mẽ cho học tập và làm việc.',
      },
    ],
  },
  {
    email: 'seller4@gmail.com',
    shopName: 'Samsung Store',
    shopDescription: 'Điện thoại Samsung Galaxy chính hãng.',
    shopSlug: 'samsung-store',
    categoryName: 'Điện thoại & Tablet',
    products: [
      {
        name: 'Samsung Galaxy S26 FE 5G 8GB/128GB',
        price: 18990000,
        discountPercent: 14,
        description: 'Samsung Galaxy S26 FE 5G 8GB/128GB với màn hình lớn, hiệu năng mượt mà và kết nối 5G.',
      },
      {
        name: 'Samsung Galaxy S26 5G 12GB/256GB',
        price: 29990000,
        description: 'Samsung Galaxy S26 5G 12GB/256GB mạnh mẽ, thiết kế gọn gàng với nhiều tính năng thông minh.',
      },
      {
        name: 'Samsung Galaxy S26+ 5G 12GB/256GB',
        price: 33990000,
        description: 'Samsung Galaxy S26+ 5G 12GB/256GB có màn hình lớn, pin bền và hiệu năng cao.',
      },
      {
        name: 'Samsung Galaxy S26 Ultra 5G 12GB/256GB',
        price: 40990000,
        discountPercent: 23,
        plus7Days: true,
        description: 'Samsung Galaxy S26 Ultra 5G 12GB/256GB với bút S Pen, camera ấn tượng và cấu hình hàng đầu.',
      },
      {
        name: 'Samsung Galaxy S26 Ultra 5G 12GB/512GB',
        price: 46990000,
        description: 'Samsung Galaxy S26 Ultra 5G 12GB/512GB lưu trữ lớn, hiệu năng mạnh cho công việc và sáng tạo.',
      },
    ],
  },
  {
    email: 'seller5@gmail.com',
    shopName: 'Apple Mac Studio',
    shopDescription: 'Các dòng laptop Apple MacBook cho học tập và đồ họa.',
    shopSlug: 'apple-mac-studio',
    categoryName: 'Laptop',
    products: [
      {
        name: 'Apple MacBook Neo 13 inch',
        price: 19499000,
        description: 'Apple MacBook Neo 13 inch gọn nhẹ, đáp ứng tốt nhu cầu học tập và làm việc hằng ngày.',
      },
      {
        name: 'Apple MacBook Air M5 13 inch 16GB/512GB',
        price: 34490000,
        description: 'Apple MacBook Air M5 13 inch 16GB/512GB mỏng nhẹ, pin bền và hiệu năng mạnh mẽ.',
      },
      {
        name: 'Apple MacBook Air M5 15 inch 16GB/512GB',
        price: 39890000,
        description: 'Apple MacBook Air M5 15 inch 16GB/512GB màn hình rộng, phù hợp làm việc đa nhiệm.',
      },
      {
        name: 'Apple MacBook Pro 14 inch M5 16GB/1TB',
        price: 51990000,
        description: 'Apple MacBook Pro 14 inch M5 16GB/1TB mạnh mẽ cho đồ họa, lập trình và sáng tạo nội dung.',
      },
      {
        name: 'Apple MacBook Pro 14 inch M5 Pro 24GB/1TB',
        price: 79990000,
        description: 'Apple MacBook Pro 14 inch M5 Pro 24GB/1TB cấu hình cao cấp cho các tác vụ chuyên nghiệp.',
      },
    ],
  },
  {
    email: 'seller6@gmail.com',
    shopName: 'Dell Vietnam Store',
    shopDescription: 'Laptop Dell văn phòng và doanh nhân XPS, Inspiron, Pro.',
    shopSlug: 'dell-vietnam-store',
    categoryName: 'Laptop',
    products: [
      {
        name: 'Dell Inspiron 15 3520 i3-1215U 8GB/512GB',
        price: 8990000,
        description: 'Dell Inspiron 15 3520 i3-1215U 8GB/512GB phù hợp học tập, văn phòng và giải trí cơ bản.',
      },
      {
        name: 'Dell Pro 15 PV 15250 P112F013',
        price: 13990000,
        description: 'Dell Pro 15 PV 15250 P112F013 bền bỉ, ổn định cho công việc văn phòng và doanh nghiệp.',
      },
      {
        name: 'Dell XPS 13 2026 DX13260 Core 5-320 16GB/512GB',
        price: 19290000,
        description: 'Dell XPS 13 2026 DX13260 Core 5-320 16GB/512GB thiết kế cao cấp, mỏng nhẹ và mạnh mẽ.',
      },
      {
        name: 'Dell XPS 13 9340 Core Ultra 7 16GB/512GB',
        price: 28980000,
        description: 'Dell XPS 13 9340 Core Ultra 7 16GB/512GB màn hình đẹp, hiệu năng cao cho công việc chuyên nghiệp.',
      },
      {
        name: 'Dell XPS 14 2026 DA14260 Ultra X7 32GB/1TB',
        price: 70990000,
        description: 'Dell XPS 14 2026 DA14260 Ultra X7 32GB/1TB cấu hình mạnh cho đồ họa và lập trình.',
      },
    ],
  },
  {
    email: 'seller7@gmail.com',
    shopName: 'Toshiba Home Store',
    shopDescription: 'Thiết bị gia dụng nhà bếp Toshiba: nồi cơm điện, lò vi sóng.',
    shopSlug: 'toshiba-home-store',
    categoryName: 'Đồ gia dụng',
    products: [
      {
        name: 'Nồi cơm điện Toshiba 1L RC-10JH1TVN(N)',
        price: 599000,
        description: 'Nồi cơm điện Toshiba 1L RC-10JH1TVN(N) nhỏ gọn, nấu cơm ngon cho gia đình ít người.',
      },
      {
        name: 'Nồi cơm điện tử Toshiba 1.8L RC-18DR5UVN(W)',
        price: 3990000,
        discountPercent: 28,
        plus7Days: true,
        description: 'Nồi cơm điện tử Toshiba 1.8L RC-18DR5UVN(W) nhiều chế độ nấu, phù hợp gia đình.',
      },
      {
        name: 'Nồi cơm điện tử Toshiba 1.8L RC-18DR4TVN(H)',
        price: 3990000,
        description: 'Nồi cơm điện tử Toshiba 1.8L RC-18DR4TVN(H) thiết kế hiện đại, nấu cơm đều và thơm ngon.',
      },
      {
        name: 'Nồi cơm điện cao tần Toshiba 1.8L RC-18RH(CG)VN',
        price: 5990000,
        description: 'Nồi cơm điện cao tần Toshiba 1.8L RC-18RH(CG)VN nấu nhanh, giữ vị ngon và tiết kiệm điện.',
      },
      {
        name: 'Lò vi sóng Toshiba ER-SGS34(S1)VN 34L',
        price: 3190000,
        description: 'Lò vi sóng Toshiba ER-SGS34(S1)VN 34L dung tích lớn, hâm nóng và nấu nướng tiện lợi.',
      },
    ],
  },
  {
    email: 'seller8@gmail.com',
    shopName: 'Panasonic Home Store',
    shopDescription: 'Tủ lạnh và máy giặt Panasonic Inverter tiết kiệm điện.',
    shopSlug: 'panasonic-home-store',
    categoryName: 'Đồ gia dụng',
    products: [
      {
        name: 'Tủ lạnh Panasonic Inverter 188L NR-BA229PKVN',
        price: 7890000,
        discountPercent: 13,
        description: 'Tủ lạnh Panasonic Inverter 188L NR-BA229PKVN nhỏ gọn, tiết kiệm điện cho gia đình nhỏ.',
      },
      {
        name: 'Tủ lạnh Panasonic Inverter 234L NR-TV261BPKV',
        price: 10390000,
        description: 'Tủ lạnh Panasonic Inverter 234L NR-TV261BPKV vận hành êm ái, bảo quản thực phẩm tươi lâu.',
      },
      {
        name: 'Tủ lạnh Panasonic Inverter 445L NR-XZ520CWKV',
        price: 19590000,
        description: 'Tủ lạnh Panasonic Inverter 445L NR-XZ520CWKV dung tích lớn, phù hợp gia đình đông người.',
      },
      {
        name: 'Tủ lạnh Panasonic Inverter 621L NR-XY680YMMV',
        price: 73400000,
        description: 'Tủ lạnh Panasonic Inverter 621L NR-XY680YMMV rộng rãi, làm lạnh nhanh và tiết kiệm điện.',
      },
      {
        name: 'Máy giặt Panasonic Inverter 10.5kg NA-FD105X3BV',
        price: 7980000,
        description: 'Máy giặt Panasonic Inverter 10.5kg NA-FD105X3BV giặt sạch, êm ái và tiết kiệm điện nước.',
      },
    ],
  },
  {
    email: 'seller9@gmail.com',
    shopName: 'Dior Beauty Store',
    shopDescription: 'Mỹ phẩm trang điểm và nước hoa cao cấp Dior.',
    shopSlug: 'dior-beauty-store',
    categoryName: 'Mỹ phẩm & Nước hoa',
    products: [
      {
        name: 'Son dưỡng Dior Addict Lip Glow Oil 001 Pink',
        price: 899000,
        description: 'Son dưỡng Dior Addict Lip Glow Oil 001 Pink mang lại đôi môi căng mọng, hồng tự nhiên.',
      },
      {
        name: 'Nước hoa Miss Dior Essence 80ml',
        price: 4450000,
        description: 'Nước hoa Miss Dior Essence 80ml hương thơm nữ tính, tươi mát và sang trọng.',
      },
      {
        name: 'Nước hoa nam Dior Sauvage EDT 100ml',
        price: 2699000,
        description: 'Nước hoa nam Dior Sauvage EDT 100ml với hương thơm mạnh mẽ, nam tính và lôi cuốn.',
      },
      {
        name: 'Nước hoa nam Dior Sauvage EDP',
        price: 2900000,
        description: "Nước hoa nam Dior Sauvage EDP phiên bản nồng nàn, lưu hương lâu và cuốn hút.",
      },
      {
        name: "Nước hoa Dior J'adore EDP 100ml",
        price: 4050000,
        discountPercent: 9,
        description: "Nước hoa Dior J'adore EDP 100ml hương hoa sang trọng, nữ tính và quyến rũ.",
      },
    ],
  },
  {
    email: 'seller10@gmail.com',
    shopName: 'YSL Beauty Store',
    shopDescription: 'Son môi và nước hoa chính hãng Yves Saint Laurent.',
    shopSlug: 'ysl-beauty-store',
    categoryName: 'Mỹ phẩm & Nước hoa',
    products: [
      {
        name: 'Son YSL Rouge Pur Couture 01 Le Rouge',
        price: 890000,
        description: 'Son YSL Rouge Pur Couture 01 Le Rouge màu đỏ kinh điển, chất son mịn và bền màu.',
      },
      {
        name: 'Son YSL Lovenude Lip Stain 6ml',
        price: 1200000,
        description: 'Son YSL Lovenude Lip Stain 6ml mang sắc màu tự nhiên, mỏng nhẹ và lâu trôi.',
      },
      {
        name: 'Nước hoa nữ YSL Libre EDP 50ml',
        price: 2950000,
        description: 'Nước hoa nữ YSL Libre EDP 50ml hương thơm tự do, hiện đại và quyến rũ.',
      },
      {
        name: 'Nước hoa nữ YSL Black Opium EDP 90ml',
        price: 3050000,
        description: 'Nước hoa nữ YSL Black Opium EDP 90ml hương ngọt ấm, nồng nàn và bí ẩn.',
      },
      {
        name: 'Nước hoa nam YSL Myslf EDP 100ml',
        price: 3500000,
        discountPercent: 23,
        description: 'Nước hoa nam YSL Myslf EDP 100ml hương gỗ thơm mát, lịch lãm và hiện đại.',
      },
    ],
  },
];

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'san-pham' : slug;
}

async function uniqueShopSlug(base: string): Promise<string> {
  let slug = base;
  let suffix = 2;
  while (await prisma.shop.findUnique({ where: { slug }, select: { id: true } })) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
  return slug;
}

async function uniqueCategorySlug(base: string): Promise<string> {
  let slug = base;
  let suffix = 2;
  while (await prisma.category.findUnique({ where: { slug }, select: { id: true } })) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
  return slug;
}

async function uniqueProductSlug(base: string): Promise<string> {
  let slug = base;
  let suffix = 2;
  while (await prisma.product.findUnique({ where: { slug }, select: { id: true } })) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
  return slug;
}

async function ensureCategory(name: string, preferredSlug: string) {
  const existingByName = await prisma.category.findFirst({ where: { name } });
  if (existingByName != null) return existingByName;

  const slug = await uniqueCategorySlug(preferredSlug);
  return prisma.category.create({
    data: {
      name,
      slug,
      status: 'ACTIVE',
    },
  });
}

type SummaryRow = {
  email: string;
  shopName: string;
  created: number;
  total: number;
  note: string;
};

async function main() {
  const discountEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const categoryByName = new Map<string, string>();
  for (const category of CATEGORIES) {
    const saved = await ensureCategory(category.name, category.slug);
    categoryByName.set(category.name, saved.id);
    console.log(`Category: ${saved.name} (${saved.slug})`);
  }

  const summary: SummaryRow[] = [];

  for (const sellerSeed of SELLERS) {
    const user = await prisma.user.findUnique({
      where: { email: sellerSeed.email },
      include: { shop: true },
    });

    if (user == null) {
      console.warn(`Không tìm thấy user: ${sellerSeed.email}`);
      summary.push({
        email: sellerSeed.email,
        shopName: '—',
        created: 0,
        total: 0,
        note: 'Không tìm thấy user',
      });
      continue;
    }

    let shopId: string;
    let shopNote = 'Đã cập nhật shop hiện có';

    if (user.shop != null) {
      const updated = await prisma.shop.update({
        where: { id: user.shop.id },
        data: {
          name: sellerSeed.shopName,
          description: sellerSeed.shopDescription,
        },
        select: { id: true },
      });
      shopId = updated.id;
    } else {
      const slug = await uniqueShopSlug(sellerSeed.shopSlug);
      const createdShop = await prisma.shop.create({
        data: {
          ownerId: user.id,
          name: sellerSeed.shopName,
          slug,
          description: sellerSeed.shopDescription,
          status: 'ACTIVE',
        },
        select: { id: true },
      });
      shopId = createdShop.id;
      shopNote = 'Chưa có shop — đã tạo shop mới';
      console.warn(`User ${sellerSeed.email} chưa có Shop — đã tạo mới (${slug}).`);
    }

    const categoryId = categoryByName.get(sellerSeed.categoryName);
    if (categoryId == null) {
      throw new Error(`Missing category ${sellerSeed.categoryName}`);
    }

    let createdCount = 0;
    for (const productSeed of sellerSeed.products) {
      const existing = await prisma.product.findFirst({
        where: { shopId, name: productSeed.name },
        select: { id: true },
      });
      if (existing != null) continue;

      const slug = await uniqueProductSlug(slugify(productSeed.name));
      const stock = randomInt(20, 81);

      await prisma.product.create({
        data: {
          shopId,
          categoryId,
          name: productSeed.name,
          slug,
          description: productSeed.description,
          price: String(productSeed.price),
          discountPercent: productSeed.discountPercent ?? 0,
          discountEndsAt: productSeed.plus7Days === true ? discountEndsAt : null,
          status: 'ACTIVE',
          inventory: {
            create: {
              quantity: stock,
              reservedQuantity: 0,
            },
          },
        },
      });
      createdCount += 1;
    }

    const total = await prisma.product.count({ where: { shopId } });
    summary.push({
      email: sellerSeed.email,
      shopName: sellerSeed.shopName,
      created: createdCount,
      total,
      note: shopNote,
    });
    console.log(
      `Seller: ${sellerSeed.email} | Shop: ${sellerSeed.shopName} | Mới: ${createdCount} | Tổng: ${total} | ${shopNote}`,
    );
  }

  console.log('\nTóm tắt:');
  console.log('Email | Tên Shop | Số SP mới tạo | Tổng SP hiện tại');
  console.log('---|---|---|---');
  for (const row of summary) {
    console.log(`${row.email} | ${row.shopName} | ${row.created} | ${row.total}`);
  }

  const missing = summary.filter((row) => row.note === 'Không tìm thấy user');
  const newlyCreatedShops = summary.filter((row) => row.note === 'Chưa có shop — đã tạo shop mới');
  if (missing.length > 0) {
    console.log(`Email chưa tìm thấy trong DB: ${missing.map((row) => row.email).join(', ')}`);
  } else {
    console.log('Không có email nào bị thiếu trong DB.');
  }
  if (newlyCreatedShops.length > 0) {
    console.log(
      `Email chưa có Shop trước khi chạy (đã tạo mới): ${newlyCreatedShops.map((row) => row.email).join(', ')}`,
    );
  } else {
    console.log('Tất cả tài khoản đều đã có Shop trước khi chạy.');
  }
}

main()
  .catch((error: unknown) => {
    console.error('Seed 10 sellers failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
