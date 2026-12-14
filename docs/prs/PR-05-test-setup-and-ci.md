# PR #5 – Thiết lập Vitest, Supertest, Playwright & GitHub Actions CI (`chore/test-setup` → `main`)

## What
Hoàn thành **Part A, Part C và Part D** của Lab 04: thiết lập hạ tầng kiểm thử 3 tầng (Unit, API/Socket, E2E) và pipeline CI tự động.

## How
- **Server (`server/`):** Cấu hình `vitest.config.ts` (`fileParallelism: false`), tách `server/.env.test` (`DATABASE_URL="file:./test.db"`) và script `setup-test-db.ts` để kiểm thử độc lập hoàn toàn với `dev.db`; export trực tiếp `app` từ `server/src/app.ts` cho Supertest.
- **Client (`client/`):** Cấu hình Vitest với môi trường `jsdom` + `@testing-library/react` + `@testing-library/jest-dom` và thêm unit test cho form cấu hình phòng & khung chat (`client/src/__tests__/room-page.test.tsx`).
- **E2E (`e2e/`):** Cấu hình `playwright.config.ts` tự khởi động server + client và thêm kịch bản `e2e/main-flow.spec.ts` dùng toàn bộ `getByRole` / `getByLabel`.
- **CI (`.github/workflows/ci.yml`):** Chạy tự động `npm ci` → `prisma generate` → `prisma migrate deploy` → `npm run lint` → `npm test` → `npm run test:e2e` trên mỗi PR và upload `playwright-report` khi thất bại.

## Weak-Test Hunt Record
- Phát hiện assertion yếu `expect(unknownAttempt.ok).toBe(false)` trong `server/tests/us02-lobby.test.ts` và thay bằng đối chiếu chính xác `{ ok: false, error: 'Mã phòng không tồn tại hoặc đã hết hiệu lực.' }` kèm kiểm tra `store.getRoom('ZZZZZZ')` là `undefined`.
- Đồng thời nâng cấp `server/tests/rooms.test.ts` dùng Supertest kết hợp truy vấn trực tiếp `prisma.room.count()` và `prisma.room.findUniqueOrThrow()` để xác minh tác dụng phụ trong DB.
