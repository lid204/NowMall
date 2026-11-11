/**
 * Read-only schema verification: confirms the additive columns from the
 * escrow / auto-complete / return-UX / multi-pin work actually exist in the
 * live database. Prints nothing but the check results; never prints the
 * connection string or credentials.
 */
import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';

const connectionString = process.env.DATABASE_URL;
if (connectionString == null || connectionString === '') {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaMariaDb(connectionString) });

const CHECKS = [
  ['wallets', 'holdBalance'],
  ['orders', 'deliveredAt'],
  ['orders', 'completedAt'],
  ['returns', 'evidenceUrls'],
  ['returns', 'returnCarrierName'],
  ['returns', 'returnTrackingCode'],
  ['returns', 'returnAddressSnapshot'],
  ['shops', 'returnAddress'],
  ['shops', 'returnPhone'],
  ['refunds', 'holdDebited'],
];

async function columnExists(table, column) {
  const rows = await prisma.$queryRaw`
    SELECT COUNT(*) AS n
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = ${table}
      AND COLUMN_NAME = ${column}`;
  return Array.isArray(rows) && rows.length > 0 && Number(rows[0].n) > 0;
}

async function enumValueExists(table, value) {
  const rows = await prisma.$queryRaw`
    SELECT COUNT(*) AS n
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = ${table}
      AND COLUMN_TYPE LIKE ${`%${value}%`}`;
  return Array.isArray(rows) && rows.length > 0 && Number(rows[0].n) > 0;
}

try {
  let failures = 0;
  for (const [table, column] of CHECKS) {
    const ok = await columnExists(table, column);
    console.log(`${ok ? 'OK  ' : 'MISS'} ${table}.${column}`);
    if (!ok) failures += 1;
  }
  // Enum members ride on the status columns' ENUM type.
  for (const [table, value] of [
    ['orders', 'COMPLETED'],
    ['returns', 'RETURNING'],
    ['returns', 'RETURNED'],
    ['returns', 'REFUNDED'],
  ]) {
    const ok = await enumValueExists(table, value);
    console.log(`${ok ? 'OK  ' : 'MISS'} ${table} enum ~ ${value}`);
    if (!ok) failures += 1;
  }  if (failures > 0) {
    console.error(`SCHEMA CHECK FAILED: ${failures} missing`);
    process.exitCode = 1;
  } else {
    console.log('SCHEMA CHECK PASSED: all additive columns present');
  }
} catch (error) {
  console.error('SCHEMA CHECK ERROR:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
