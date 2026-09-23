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
}

await main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
