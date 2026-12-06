// Phase 13 E2E helper — dev only. Promote the throwaway E2E account to SELLER
// without requiring the SELLER seed password (which lives only in backend/.env).
// Uses mysql2 directly so no Prisma adapter is needed.
//   node scripts/e2e-promote-seller.mjs [email]
import 'dotenv/config';
import mysql from 'mysql2/promise';

function parseDatabaseUrl(url) {
  // mysql://root:@localhost:3306/nowmall
  const u = new URL(url);
  return { host: u.hostname, port: Number(u.port), user: u.username, password: u.password, database: u.pathname.slice(1) };
}

const EMAIL = process.argv[2] ?? 'seller_e2e@nowmall.local';
const raw = process.env.DATABASE_URL;
if (!raw) {
  console.error('DATABASE_URL missing');
  process.exit(1);
}
const cfg = parseDatabaseUrl(raw);
const conn = await mysql.createConnection({
  host: cfg.host,
  port: cfg.port,
  user: cfg.user,
  password: cfg.password,
  database: cfg.database,
});
try {
  const [res] = await conn.execute('UPDATE users SET role=? WHERE email=?', ['SELLER', EMAIL]);
  if (res.affectedRows === 0) {
    console.error(`no such user: ${EMAIL}`);
    process.exitCode = 1;
  } else {
    const [rows] = await conn.execute('SELECT id, email, role FROM users WHERE email=?', [EMAIL]);
    console.log(`promoted ${rows[0].email} -> ${rows[0].role} (${rows[0].id})`);
  }
} finally {
  await conn.end();
}