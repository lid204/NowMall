import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const connectionString = process.env.DATABASE_URL;
if (connectionString == null || connectionString === '') {
  throw new Error('DATABASE_URL is not set');
}

const adapter = new PrismaMariaDb(connectionString);
const prisma = new PrismaClient({ adapter });

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '../..');
const MEDIA_ROOT = resolve(REPO_ROOT, 'frontend/public/seed-media');
const MANIFEST_PATH = resolve(SCRIPT_DIR, 'seed-media-manifest.json');
const SUPPORTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.svg'];

type ManifestBrand = {
  file: string;
  source?: string;
};

type ManifestProduct = {
  name: string;
  file: string;
};

type ManifestShop = {
  email: string;
  shopName: string;
  logo?: ManifestBrand;
  products: ManifestProduct[];
};

type Manifest = {
  basePublicPath: string;
  brandsDir: string;
  productsDir: string;
  shops: ManifestShop[];
};

type ResolvedFile = {
  fileName: string;
  url: string;
};

function readManifest(): Manifest {
  const raw = readFileSync(MANIFEST_PATH, 'utf8');
  return JSON.parse(raw) as Manifest;
}

function isNonEmptyFile(filePath: string): boolean {
  try {
    return existsSync(filePath) && statSync(filePath).isFile() && statSync(filePath).size > 0;
  } catch {
    return false;
  }
}

function resolveMediaFile(
  folder: string,
  basePublicPath: string,
  manifestFile: string,
): ResolvedFile | null {
  const safeName = manifestFile.replace(/\\/g, '/').split('/').pop() ?? '';
  if (safeName === '' || safeName.startsWith('.')) return null;
  const ext = safeName.includes('.') ? safeName.slice(safeName.lastIndexOf('.')).toLowerCase() : '';
  const stem = ext !== '' ? safeName.slice(0, -ext.length) : safeName;

  const candidates: string[] = [];
  if (ext !== '' && SUPPORTED_EXTENSIONS.includes(ext)) candidates.push(safeName);
  for (const supportedExt of SUPPORTED_EXTENSIONS) {
    const candidate = `${stem}${supportedExt}`;
    if (!candidates.includes(candidate)) candidates.push(candidate);
  }

  for (const candidate of candidates) {
    const absolutePath = resolve(MEDIA_ROOT, folder, candidate);
    if (isNonEmptyFile(absolutePath)) {
      const publicPath = `${basePublicPath.replace(/\/+$/, '')}/${folder}/${candidate}`;
      return { fileName: candidate, url: publicPath };
    }
  }
  return null;
}

function storedSeedFileExists(url: string, publicPathPrefix: string): boolean {
  if (!url.startsWith(`${publicPathPrefix}/`)) return false;
  const relativePath = url.slice(publicPathPrefix.length + 1);
  const absolutePath = resolve(MEDIA_ROOT, relativePath);
  return isNonEmptyFile(absolutePath);
}

type ShopSummary = {
  email: string;
  shopName: string;
  logoStatus: string;
  linkedProducts: number;
  updatedProducts: number;
  keptProducts: number;
  missingFiles: number;
};

async function main() {
  const manifest = readManifest();
  const basePath = manifest.basePublicPath.replace(/\/+$/, '');
  const summary: ShopSummary[] = [];

  // Keep the static preview page in sync with the backend manifest.
  writeFileSync(resolve(MEDIA_ROOT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(`Media root: ${MEDIA_ROOT}`);
  console.log('Chỉ gắn file thực sự tồn tại; không xóa ảnh thật đã upload; không tạo ảnh trùng.');

  for (const shopSeed of manifest.shops) {
    const row: ShopSummary = {
      email: shopSeed.email,
      shopName: shopSeed.shopName,
      logoStatus: 'chưa có file logo',
      linkedProducts: 0,
      updatedProducts: 0,
      keptProducts: 0,
      missingFiles: 0,
    };

    const user = await prisma.user.findUnique({
      where: { email: shopSeed.email },
      include: { shop: true },
    });

    if (user == null) {
      row.logoStatus = 'không tìm thấy user';
      console.warn(`Bỏ qua ${shopSeed.email}: không tìm thấy user.`);
      summary.push(row);
      continue;
    }
    if (user.shop == null) {
      row.logoStatus = 'user chưa có Shop';
      console.warn(`Bỏ qua ${shopSeed.email}: user chưa có Shop.`);
      summary.push(row);
      continue;
    }

    // Shop.logo
    const logoFile = shopSeed.logo != null
      ? resolveMediaFile(manifest.brandsDir, basePath, shopSeed.logo.file)
      : null;
    if (logoFile == null) {
      row.logoStatus = 'chưa có file logo';
    } else if (user.shop.logo === logoFile.url) {
      row.logoStatus = `đã có (${logoFile.fileName})`;
    } else if (user.shop.logo != null && user.shop.logo.trim() !== '' && !user.shop.logo.startsWith(`${basePath}/`)) {
      // Preserve a real logo the seller uploaded themselves.
      row.logoStatus = `giữ logo hiện có (${user.shop.logo})`;
    } else {
      await prisma.shop.update({
        where: { id: user.shop.id },
        data: { logo: logoFile.url },
      });
      row.logoStatus = `đã gắn (${logoFile.fileName})`;
    }

    // Product images
    for (const productSeed of shopSeed.products) {
      const existingProduct = await prisma.product.findFirst({
        where: { shopId: user.shop.id, name: productSeed.name },
        include: { images: { orderBy: { sortOrder: 'asc' } } },
      });
      if (existingProduct == null) {
        console.warn(`Bỏ qua sản phẩm chưa có trong DB: ${shopSeed.email} / ${productSeed.name}`);
        row.missingFiles += 1;
        continue;
      }

      const productFile = resolveMediaFile(manifest.productsDir, basePath, productSeed.file);
      if (productFile == null) {
        row.missingFiles += 1;
        continue;
      }

      const images = existingProduct.images;
      if (images.some((image) => image.imageUrl === productFile.url)) {
        row.keptProducts += 1;
        continue;
      }

      const realImages = images.filter((image) => !image.imageUrl.startsWith(`${basePath}/`));
      if (realImages.length > 0) {
        // Never overwrite or crowd out images uploaded by the seller.
        row.keptProducts += 1;
        continue;
      }

      if (images.length === 0) {
        await prisma.productImage.create({
          data: {
            productId: existingProduct.id,
            imageUrl: productFile.url,
            sortOrder: 0,
            isPrimary: true,
          },
        });
        row.linkedProducts += 1;
        continue;
      }

      // Only seed-managed images remain. Update one whose local file no longer exists
      // (for example when the extension changes from .jpg to .png).
      const staleSeedImage = images.find((image) => !storedSeedFileExists(image.imageUrl, basePath));
      if (staleSeedImage != null) {
        await prisma.productImage.update({
          where: { id: staleSeedImage.id },
          data: { imageUrl: productFile.url },
        });
        row.updatedProducts += 1;
      } else {
        row.keptProducts += 1;
      }
    }

    summary.push(row);
    console.log(
      `Shop: ${shopSeed.email} | Logo: ${row.logoStatus} | Gắn mới: ${row.linkedProducts} | Cập nhật: ${row.updatedProducts} | Giữ nguyên: ${row.keptProducts} | Thiếu file: ${row.missingFiles}`,
    );
  }

  const totalLinked = summary.reduce((sum, row) => sum + row.linkedProducts, 0);
  const totalUpdated = summary.reduce((sum, row) => sum + row.updatedProducts, 0);
  const totalKept = summary.reduce((sum, row) => sum + row.keptProducts, 0);
  const totalMissing = summary.reduce((sum, row) => sum + row.missingFiles, 0);

  console.log('\nTóm tắt seed-media:');
  console.log('Email | Logo | SP gắn mới | SP cập nhật | SP giữ nguyên | File còn thiếu');
  console.log('---|---|---|---|---|---');
  for (const row of summary) {
    console.log(
      `${row.email} | ${row.logoStatus} | ${row.linkedProducts} | ${row.updatedProducts} | ${row.keptProducts} | ${row.missingFiles}`,
    );
  }
  console.log(
    `Tổng: gắn mới ${totalLinked}, cập nhật ${totalUpdated}, giữ nguyên ${totalKept}, file sản phẩm còn thiếu ${totalMissing}.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error('Seed media failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
