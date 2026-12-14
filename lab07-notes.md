# Lab 07 – Secure AI Code Notes & Exit Ticket

- **Sinh viên:** Dương Khánh Hòa (`DE180869`)
- **Vai trò (S6–S10):** Security & DevOps Lead
- **Dự án:** Phòng chơi game đa người real-time (**Caro 15×15** + **Pictionary**)
- **Thư mục bàn giao:** `D:\Workspace\AI_Course\Lab7` và `D:\Workspace\AI_Course\Lab7_DuongKhanhHoa_DE180869.zip`

---

## 1. Đối chiếu tiêu chí chấm điểm Lab 07 (Mức tối đa 2 / 2)

| Tiêu chí | Yêu cầu Lab 07 | Tệp / Bằng chứng trong gói nộp | Trạng thái |
|---|---|---|---|
| **Part A – Scan** | Chạy Semgrep (SAST), `npm audit --workspaces` và AI security review (chưa sửa code) | `docs/notes/ai-security-review.md`, `.semgrepignore`, kết quả `npm audit --workspaces` (7 high / 3 gói transitive) trong `docs/security-report.md` | Đạt |
| **Part B – Triage** | 1 bảng triage hợp nhất, giải thích rõ *False positives*, tự kiểm tra đủ 5 mục bắt buộc | `docs/security-report.md` (Mục 2: 9 dòng triage gồm 3 False positives có lý giải kỹ thuật; Mục 3: đủ 5 manual self-checks) | Đạt |
| **Part C – Fix ≥ 3 issues** | Sửa tận gốc ≥ 3 lỗi thật, viết test bắt được lỗi (đỏ trước → xanh sau), không dùng `// nosemgrep` / `eslint-disable` / `.skip` | **F1** (`schema.prisma`, migration `20261209000000_add_room_owner`, `rooms.ts`, `rooms-api.ts`), **F2** (`rate-limiter.ts`, `lobby-handlers.ts`, `pictionary.ts`, `lobby-store.ts`), **F3** (`app.ts`, `rooms.ts`, `http-server.ts`), test `server/tests/security-fixes.test.ts` (4 failed → 4 passed) | Đạt |
| **Part D – Prompt Injection** | Ghi chú 3 câu hỏi thảo luận demo + các nguồn văn bản không tin cậy trong dự án & cách phòng thủ | `docs/security-report.md` (Mục 5) | Đạt |
| **Part E – Prevention** | Thêm job `security` (`semgrep/semgrep --config auto --error`) & `npm audit --audit-level=high` vào CI; thêm `## Security rules` vào `CLAUDE.md` | `.github/workflows/ci.yml`, `.semgrepignore`, `CLAUDE.md` (58 dòng < 150), `.env.example` | Đạt |
| **PR & Nhật ký cá nhân** | Ghi lại bằng chứng fix PR và nhật ký kỹ sư | `docs/prs/PR-10-security-fixes.md`, `logs/duong-khanh-hoa.md`, `README.md` | Đạt |

---

## 2. Kịch bản trình bày Exit Ticket (Đúng 1 phút — Lỗ hổng nguy hiểm nhất: F1 IDOR)

> **Mục tiêu:** Trình bày ngắn gọn trong ~60 giây trước lớp về phát hiện nguy hiểm nhất của nhóm: kẻ tấn công có thể làm gì và nhóm đã sửa tận gốc như thế nào.

- **[0:00 – 0:15] Mở đầu & tên lỗ hổng:**
  *"Phát hiện nguy hiểm nhất trong dự án phòng chơi Caro + Pictionary của nhóm mình là lỗ hổng **Broken Access Control dạng IDOR** trên hai API `PUT` và `DELETE /api/rooms/:id` — lỗ hổng kinh điển của code web do AI sinh khi chỉ làm đúng chức năng CRUD mà quên kiểm tra quyền sở hữu."*
- **[0:15 – 0:35] Kẻ tấn công có thể làm gì:**
  *"Trước khi sửa, chỉ cần gọi `GET /api/rooms` là kẻ tấn công lấy được toàn bộ `id` phòng công khai, rồi chạy vòng lặp gọi `DELETE /api/rooms/:id` hoặc `PUT /api/rooms/:id` để phá hỏng hoặc xóa sạch cấu hình phòng của mọi người chơi khác. Nhóm mình đã viết test đỏ tái hiện trước và thấy User B thật sự sửa được phòng của User A với mã `200 OK`."*
- **[0:35 – 0:55] Cách sửa tận gốc & kiểm chứng:**
  *"Để sửa tận gốc, nhóm thêm cột `ownerId` vào bảng `Room` qua Prisma migration, tạo định danh phiên UUID bằng Web Crypto ở client gửi qua header `X-Client-Id`, và bắt buộc máy chủ đối chiếu `existing.ownerId === callerId` trước mọi thao tác sửa/xóa — trả `403 Forbidden` nếu không khớp. Đồng thời dùng `publicRoomSelect` ẩn hoàn toàn `ownerId` khỏi các phản hồi công khai để không ai đọc trộm được ID chủ phòng, và dùng `z.strictObject` chặn Mass Assignment."*
- **[0:55 – 1:00] Kết luận & phòng ngừa:**
  *"Sau bản vá, 4/4 test bảo mật chuyển xanh và nhóm đã bật Semgrep CI cùng `Security rules` trong `CLAUDE.md` để ngăn lỗi tương tự lặp lại."*

---

## 3. Lệnh tự kiểm tra lại sau khi giải nén

```powershell
npm.cmd ci
Copy-Item .env.example server/.env
npm.cmd run db:setup
npm.cmd run lint
npm.cmd run build
npm.cmd test
npm.cmd run test:e2e
npm.cmd audit --workspaces
```
