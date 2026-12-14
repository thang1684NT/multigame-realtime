# PR-10 – Security Audit, Root-Cause Fixes (F1–F3) & CI Security Gate

- **Branch:** `sec/scan-and-fix`
- **Role / Author:** Dương Khánh Hòa (DE180869) — *Security & DevOps lead (S6–S10)*
- **Lab:** Lab 07 – Secure AI Code

## Tóm tắt thay đổi

### 1. Sửa tận gốc 3 lỗ hổng bảo mật thực tế (Part C)
- **F1 (`HIGH`) – Chặn IDOR & Mass Assignment trên `/api/rooms/:id`:**
  - Thêm cột `ownerId` (`String @default("")`) vào `model Room` trong `server/prisma/schema.prisma` kèm migration `server/prisma/migrations/20261209000000_add_room_owner/migration.sql`.
  - Cập nhật `server/src/routes/rooms.ts`:
    - Validate header `X-Client-Id` (UUID) bằng `clientIdHeaderSchema` và lưu `ownerId` khi tạo phòng (`POST /api/rooms`).
    - Dùng `publicRoomSelect` để **tuyệt đối không lộ `ownerId`** trong các phản hồi công khai (`GET`/`POST`/`PUT`).
    - Kiểm tra quyền sở hữu trên máy chủ (`existing.ownerId === callerId`) trước khi `PUT` hoặc `DELETE`, trả `403 Forbidden` nếu không khớp hoặc thiếu header.
  - Cập nhật `client/src/rooms-api.ts` tự sinh UUID định danh trình duyệt an toàn bằng Web Crypto (`crypto.randomUUID` / `crypto.getRandomValues`), lưu `localStorage` và gửi kèm header `X-Client-Id` cho các yêu cầu ghi.
- **F2 (`HIGH` / `MEDIUM`) – Rate Limiting Socket.IO & Giới hạn bộ nhớ RAM chống DoS:**
  - Tạo `server/src/sockets/rate-limiter.ts` (`SocketRateLimiter` kiểu sliding-window theo `socket.id`, tự dọn bộ nhớ khi `disconnect`).
  - Áp giới hạn tốc độ trong `server/src/sockets/lobby-handlers.ts`: `guess:submit` (5 lần / 5 giây chặn brute-force 120 từ Pictionary), `chat:send` (10 tin / 10 giây), `room:create` (5 phòng / 60 giây), `draw:stroke` (60 lô / 2 giây).
  - Thêm trần bộ nhớ trong `server/src/games/pictionary.ts` (`MAX_STROKES_PER_ROUND = 500`) và `server/src/rooms/lobby-store.ts` (`MAX_ACTIVE_ROOMS = 200`, `MAX_EXPIRED_CODES = 1000`).
- **F3 (`MEDIUM`) – HTTP Security Headers, Validate `req.params.id` bằng Zod & Siết Socket.IO Buffer/CORS:**
  - Thêm middleware `securityHeaders` trong `server/src/app.ts` (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy`).
  - Thêm `validateRoomIdParam` dùng Zod (`^[a-zA-Z0-9_-]{1,64}$`) cho mọi route `/:id` trong `server/src/routes/rooms.ts`.
  - Giới hạn `maxHttpBufferSize: 32 * 1024` (32 KB) và đọc danh sách origin tường minh từ biến môi trường `ALLOWED_ORIGINS` (không chấp nhận wildcard `*`) trong `server/src/http-server.ts` + `.env.example`.

### 2. Phòng ngừa lâu dài (Part E)
- Thêm `.semgrepignore` bỏ qua thư mục build/test/docs.
- Cập nhật `.github/workflows/ci.yml`: thêm bước `npm audit --audit-level=high` trong job `test` và job `security` (`container: semgrep/semgrep`, `semgrep scan --config auto --error`).
- Thêm mục `## Security rules` trong `CLAUDE.md` (giữ tổng độ dài 58 dòng < 150 dòng).

### 3. Báo cáo & kiểm thử (Part A, B, D)
- Thêm bộ test bảo mật `server/tests/security-fixes.test.ts` (4 kịch bản: viết đỏ trước → chạy xanh sau bản vá mà không sửa test).
- Cập nhật `server/tests/rooms.test.ts` gửi header `X-Client-Id` cho luồng CRUD hợp lệ.
- Hoàn thiện báo cáo hợp nhất tại `docs/security-report.md` và ảnh chụp đánh giá trước bản vá tại `docs/notes/ai-security-review.md`.

## Checklist xác minh trước khi merge
- [x] `server/tests/security-fixes.test.ts` báo đỏ (`4 failed`) trên code cũ và chuyển xanh (`4 passed`) sau bản vá mà không sửa file test.
- [x] Không dùng bất kỳ `// nosemgrep`, `eslint-disable`, `@ts-ignore` hay `.skip` nào để che giấu cảnh báo.
- [x] Toàn bộ `npm run lint`, `npm run build`, `npm test` (29/29) và `npm run test:e2e` (Playwright) đều xanh.
