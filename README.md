# NowMall

Nền tảng thương mại điện tử tích hợp livestream bán hàng và tương tác realtime.

## Kiến trúc

```
luanvantotnghiep/
├── frontend/    Next.js 16 + TypeScript + Tailwind CSS + App Router  → :3000
├── backend/     NestJS 12 + TypeScript (Modular Monolith)            → :3001
├── .env.example
├── .gitignore
└── README.md
```

**Stack:**

| Thành phần | Công nghệ |
|---|---|
| Frontend | Next.js 16, TypeScript, Tailwind CSS 4, App Router |
| Backend | Node.js, NestJS 12, TypeScript |
| Database | MySQL (WAMP, port 3306) + Prisma 7 |
| Auth | JWT (access + refresh), bcrypt, RBAC foundation |
| Realtime (Phase 3+) | Socket.IO + Redis (Docker, port 6379) |

**Roles baseline:** `USER`, `SELLER`, `ADMIN` — không thêm role khác.

## Yêu cầu

- Node.js v24.14.0
- npm (không dùng pnpm/yarn)
- MySQL đang chạy qua WAMP (port 3306)
- Redis đang chạy trong Docker (`nowmall-redis`, port 6379)

## Cấu hình môi trường

```bash
cp .env.example backend/.env
# Điền secrets thật vào backend/.env (không commit)
```

Các biến cần thiết:

```env
DATABASE_URL="mysql://root:@localhost:3306/nowmall"
JWT_ACCESS_SECRET=<random>
JWT_REFRESH_SECRET=<random>
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
ADMIN_EMAIL=admin@nowmall.local
ADMIN_PASSWORD=<password-that>
ADMIN_FULL_NAME=NowMall Administrator
```

## Cài đặt & chạy

```bash
# Cài dependencies
cd frontend && npm install
cd ../backend && npm install

# Prisma — tạo client + migration (backend/)
npm run prisma:generate
npm run prisma:migrate   # tạo bảng users
npm run seed             # tạo ADMIN mặc định (idempotent)

# Terminal 1 — Backend (port 3001)
cd backend && npm run start:dev

# Terminal 2 — Frontend (port 3000)
cd frontend && npm run dev
```

## Kiểm tra

- Backend health: `GET http://localhost:3001/health`
- Auth API: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`
- Frontend: `http://localhost:3000/login`, `http://localhost:3000/register`

## Build kiểm tra

```bash
cd frontend && npm run build && npm run lint
cd ../backend && npm run build && npm run lint && npm test
```
