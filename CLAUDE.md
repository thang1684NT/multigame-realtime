# CLAUDE.md

## Project

Phòng chơi game đa người real-time cho nhóm sinh viên nói tiếng Việt. Hai trò đầu là Caro và vẽ đoán chữ. Đặc tả ở [docs/PRD.md](docs/PRD.md). Phạm vi M1 là CRUD cấu hình phòng (US-01).

## Stack

- client: React, Vite, TypeScript, CSS.
- server: Node.js, Express, TypeScript, Zod và Prisma ORM 6 với SQLite.
- npm workspaces cho client và server. concurrently chạy hai tiến trình dev, tsx chạy TypeScript cho server và kiểm thử API.
- ESLint và typescript-eslint kiểm tra mã TypeScript. Kiểm thử API dùng Node test runner.

## Commands

Chạy từ thư mục gốc. Trên Windows PowerShell có thể dùng npm.cmd thay npm.

| Việc | Lệnh |
|---|---|
| Cài theo lockfile | npm ci |
| Chuẩn bị DB cục bộ sau khi cấu hình môi trường | npm run db:setup |
| Chạy client và API | npm run dev |
| Chạy riêng client hoặc API | npm run dev -w client hoặc npm run dev -w server |
| Kiểm thử API trên SQLite tạm | npm test |
| Kiểm tra lint | npm run lint |
| Build cả hai workspace | npm run build |

Khi đổi schema, chạy npx prisma migrate dev --name <change> trong server. Xem README về biến môi trường và cổng.

## Structure

- client/src/ – màn hình, CSS, client HTTP.
- server/src/routes/ – REST routes và validation của từng tài nguyên.
- server/prisma/ – schema và migration.
- server/tests/ – kiểm thử API.
- docs/ – problem statement và PRD. Templates/ – mẫu của môn.

## Conventions

- TypeScript strict. Dùng tên tiếng Anh cho code và nhãn tiếng Việt cho giao diện.
- REST dùng danh từ số nhiều, ví dụ /api/rooms. Phản hồi lỗi có dạng { "error": "..." }. Dữ liệu không hợp lệ trả 400, không tìm thấy trả 404.
- Dùng Zod để kiểm tra body ở route. GET và DELETE theo ID dùng ID thật của phòng.
- Giao diện gọi đường dẫn tương đối /api. Vite proxy sang server trong dev.

## Workflow

- Đọc docs/PRD.md. Trình bày kế hoạch và danh sách file, chờ duyệt trước khi viết tính năng.
- Làm trên nhánh riêng và mở PR. Thành viên khác review trước khi merge. Tránh commit trực tiếp lên main.
- Không đọc, tạo, chỉnh hoặc commit file .env thật. Ghi biến mẫu trong .env.example và giữ bí mật trong môi trường chạy.
- Giải thích lý do trước khi thêm gói. Kiểm thử phạm vi được giao và cập nhật README khi lệnh thay đổi.
