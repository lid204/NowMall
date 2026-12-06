import { Prisma } from '@prisma/client';

const WHITESPACE = /\s+/gu;
const LIKE_META_CHARACTERS = /[\\%_]/gu;

/** Normalize free-text search so casing and whitespace do not affect matching. */
export function normalizeSearchTerm(value: string | null | undefined): string | null {
  if (value == null) return null;

  const normalized = value.trim().replace(WHITESPACE, '').toLowerCase();
  return normalized === '' ? null : normalized;
}

/** Escape user input before embedding it in a SQL LIKE pattern. */
export function escapeLikePattern(value: string): string {
  return value.replace(LIKE_META_CHARACTERS, '\\$&');
}

/** Build an escaped, normalized contains pattern for a parameterized LIKE clause. */
export function normalizedContainsPattern(value: string | null | undefined): string | null {
  const normalized = normalizeSearchTerm(value);
  return normalized == null ? null : `%${escapeLikePattern(normalized)}%`;
}

const SQL_WHITESPACE: readonly Prisma.Sql[] = [
  Prisma.sql`' '`,
  Prisma.sql`CHAR(9)`,
  Prisma.sql`CHAR(10)`,
  Prisma.sql`CHAR(11)`,
  Prisma.sql`CHAR(12)`,
  Prisma.sql`CHAR(13)`,
  Prisma.sql`CONVERT(UNHEX('C2A0') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E19A80') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E28080') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E28081') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E28082') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E28083') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E28084') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E28085') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E28086') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E28087') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E28088') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E28089') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E2808A') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E280A8') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E280A9') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E280AF') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E2819F') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('E38080') USING utf8mb4)`,
  Prisma.sql`CONVERT(UNHEX('EFBBBF') USING utf8mb4)`,
];

/**
 * Normalize a SQL text expression using every whitespace code point removed by
 * JavaScript's `\s`, keeping frontend and backend matching behavior identical.
 * All fragments in this function are static; user values remain parameterized.
 */
export function normalizedSqlText(column: Prisma.Sql): Prisma.Sql {
  let normalized = column;
  for (const whitespace of SQL_WHITESPACE) {
    normalized = Prisma.sql`REPLACE(${normalized}, ${whitespace}, '')`;
  }
  return Prisma.sql`LOWER(${normalized})`;
}
