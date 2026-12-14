# AI Security Review (Part A – Pre-Fix Snapshot)

Phạm vi kiểm tra: toàn bộ `server/src/`, `client/src/`, `tools/mcp-pictionary-words/` và cấu hình môi trường trước khi áp dụng bản vá Part C. **Chưa sửa mã nguồn ở bước này.**

## Phát hiện chi tiết

### 1. [HIGH] Broken Access Control (IDOR) trên `PUT` và `DELETE /api/rooms/:id`
- **Vị trí:** `server/src/routes/rooms.ts:47-58`, `server/prisma/schema.prisma:20-27`
- **Cách khai thác:** Kẻ tấn công gọi `GET /api/rooms` để lấy toàn bộ danh sách `id`, sau đó lặp `DELETE /api/rooms/:id` hoặc `PUT /api/rooms/:id` để sửa/xóa sạch cấu hình phòng do người khác tạo mà không có bất kỳ kiểm tra chủ sở hữu nào trên máy chủ.
- **Cách sửa:** Lưu `ownerId` trên bảng `Room` (Prisma migration), đọc mã định danh phiên hợp lệ từ header `X-Client-Id` (validate bằng Zod), và kiểm tra `room.ownerId === callerId` ở server trước mọi thao tác `PUT` / `DELETE`, trả `403 Forbidden` nếu không khớp.

### 2. [HIGH] Thiếu Rate Limiting trên Socket.IO (Brute-force Pictionary & Spam) + Không giới hạn bộ nhớ RAM (`strokes`, `rooms`, `expiredCodes`)
- **Vị trí:** `server/src/sockets/lobby-handlers.ts:212-308`, `server/src/rooms/lobby-store.ts:62-298`, `server/src/games/pictionary.ts:154-169`
- **Cách khai thác:**
  1. Bộ từ `words.vi.json` có 120 từ; vì `guess:submit` không giới hạn tốc độ theo socket, một người chơi mở DevTools chạy vòng lặp gửi toàn bộ 120 từ trong `< 50ms` để chắc chắn đoán đúng đầu tiên ở mọi vòng Pictionary.
  2. Người vẽ hoặc kẻ tấn công có thể liên tục phát `draw:stroke` (200 điểm/gói) không có trần `MAX_STROKES_PER_ROUND`, hoặc tạo phòng hàng loạt không có trần `MAX_ACTIVE_ROOMS` / `MAX_EXPIRED_CODES`, làm tràn bộ nhớ RAM máy chủ (Denial of Service).
- **Cách sửa:** Xây dựng bộ giới hạn tốc độ sliding-window theo từng `socket.id` (`server/src/sockets/rate-limiter.ts`) cho `guess:submit`, `chat:send`, `room:create`, `draw:stroke`; bổ sung trần `MAX_STROKES_PER_ROUND = 500`, `MAX_ACTIVE_ROOMS = 200` và giới hạn `MAX_EXPIRED_CODES = 1000`.

### 3. [MEDIUM] Thiếu HTTP Security Headers, chưa validate `req.params.id` bằng Zod và Socket.IO buffer/CORS quá rộng
- **Vị trí:** `server/src/app.ts:26-36`, `server/src/routes/rooms.ts:33-58`, `server/src/http-server.ts:7-16`
- **Cách khai thác:**
  1. Thiếu `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` khiến ứng dụng thiếu lớp phòng thủ cơ bản trước clickjacking và MIME sniffing.
  2. `request.params.id` đi thẳng vào Prisma mà chưa validate độ dài/ký tự bằng Zod.
  3. `SocketIOServer` để mặc định `maxHttpBufferSize` là 1 MB (quá lớn so với payload JSON game ≤ 16–32 KB) và chưa khai báo cấu hình allowlist `ALLOWED_ORIGINS` rõ ràng cho môi trường deploy.
- **Cách sửa:** Thêm middleware security headers trong `server/src/app.ts`, validate `req.params.id` bằng Zod (`roomIdParamSchema`), và giới hạn `maxHttpBufferSize: 32 * 1024` kèm kiểm tra origin an toàn trong `server/src/http-server.ts`.

### 4. [FALSE POSITIVE – Cần kiểm chứng] Biến `secretWord` trong Pictionary & SQL Injection trên Prisma
- **Vị trí:** `server/src/games/pictionary.ts:36`, `server/src/routes/rooms.ts:34`
- **Đánh giá:**
  - `secretWord` là từ khóa trò chơi (ví dụ `"phở bò"`), không phải khóa API hay bí mật hệ thống; máy chủ đã lọc gửi `secretWord: null` cho người đoán.
  - Prisma `findUnique` / `create` / `update` dùng truy vấn tham số hóa hoàn toàn, không có `$queryRawUnsafe`. Cần thêm test gửi chuỗi `' OR 1=1 --` vào `GET /api/rooms/:id` và `POST /api/rooms` để chứng minh.

### 5. [INFO / KNOWN RISK] Xác thực bằng mật khẩu & JWT
- **Đánh giá:** Chưa triển khai tài khoản mật khẩu ở mốc M2 (theo mục Out of scope của `docs/PRD.md`). Khi bổ sung Auth đầy đủ ở giai đoạn tiếp theo, bắt buộc dùng `bcrypt`/`argon2` và `JWT_SECRET` đọc từ biến môi trường `.env`.
