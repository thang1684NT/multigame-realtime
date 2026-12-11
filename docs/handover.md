# Bàn giao vai trò sau Session 6 (Role Rotation Handover)

Sau mốc **M2 – MVP Checkpoint**, các thành viên luân chuyển vai trò để mỗi người đều trải nghiệm một mảng trách nhiệm mới trong nửa sau môn học (Session 6 – Session 10).

## Bàn giao từ Tech Lead (S1–S5: Dương Khánh Hòa → chuyển sang Security & DevOps Lead cho S6–S10)

1. **Lệnh thường dùng hằng ngày:**
   - Khởi chạy local: `npm.cmd ci` → `Copy-Item .env.example server/.env` → `npm.cmd run db:setup` → `npm.cmd run dev`.
   - Kiểm tra trước khi mở PR: `npm.cmd run lint`, `npm.cmd test` (`25` bài test Vitest), `npm.cmd run build`, `npm.cmd run test:e2e` (Playwright chạy độc lập trên cổng `5179`/`3009`).
2. **Điểm kiến trúc cần giữ nguyên:**
   - Trạng thái phòng chờ/ván chơi giữ trong RAM (`server/src/rooms/lobby-store.ts`), game engine tách độc lập trong `server/src/games/` (`caro.ts`, `pictionary.ts`).
   - Toàn bộ màu sắc & khoảng cách UI đọc từ một nguồn duy nhất: `client/src/styles/tokens.css` (không viết mã hex rời rạc).
3. **Công việc ưu tiên ở Session 7 (Security & DevOps):**
   - Rà soát bảo mật Socket.IO/Express (rate limiting, sanitize input, helmet/headers, kiểm tra phụ thuộc `npm audit`).
   - Xử lý hai issue `must-fix` từ `docs/mvp-feedback-issues.md` (thông báo chuyển host `US-05` và phản hồi loading khi vào phòng).
4. **Công cụ hỗ trợ sẵn trong repo:**
   - `.claude/commands/test-and-fix.md`, `.claude/agents/code-reviewer.md`, `.mcp.json` (`playwright` + `pictionary-words`) và CI tại `.github/workflows/ci.yml`.
