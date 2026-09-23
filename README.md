# NowMall

Nền tảng thương mại điện tử tích hợp livestream bán hàng và tương tác realtime.

## Kiến trúc (Phase 1)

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
| Database (Phase 2+) | MySQL (WAMP, port 3306) + Prisma |
| Realtime (Phase 3+) | Socket.IO + Redis (Docker, port 6379) |

**Roles baseline:** `USER`, `SELLER`, `ADMIN` — không thêm role khác.

## Yêu cầu

- Node.js v24.14.0
- npm (không dùng pnpm/yarn)
- MySQL đang chạy qua WAMP (port 3306) — chỉ cần cho Phase 2+
- Redis đang chạy trong Docker (`nowmall-redis`, port 6379) — chỉ cần cho Phase 3+

## Cài đặt & chạy

```bash
# Cài dependencies
cd frontend && npm install
cd ../backend && npm install

# Terminal 1 — Backend (port 3001)
cd backend
npm run start:dev

# Terminal 2 — Frontend (port 3000)
cd frontend
npm run dev
```

## Kiểm tra

- Backend health check: `GET http://localhost:3001/health`
- Frontend kiểm tra kết nối: `http://localhost:3000/health`

## Build kiểm tra

```bash
cd frontend && npm run build
cd ../backend && npm run build
```

## Biến môi trường

Copy `.env.example` thành `.env` (root) hoặc `frontend/.env.local` nếu cần thay đổi mặc định. Mọi file `.env` đều nằm trong `.gitignore`.
