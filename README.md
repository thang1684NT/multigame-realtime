# Phòng chơi game đa người real-time

Đồ án nhóm cho hai trò đầu tiên là Caro và vẽ đoán chữ. Mốc M1 cung cấp trang quản lý cấu hình phòng và API CRUD cho US-01. Đọc [PRD](docs/PRD.md) để xem các mốc gameplay tiếp theo.

## Cài và chạy

Dùng Git, Node.js 24 LTS và npm. Chạy các lệnh từ thư mục gốc của repo sau khi checkout nhánh chứa scaffold.

**PowerShell**

```powershell
npm.cmd ci
Copy-Item .env.example server/.env
npm.cmd run db:setup
npm.cmd run dev
```

**Bash**

```bash
npm ci
cp .env.example server/.env
npm run db:setup
npm run dev
```

Chỉ sao chép file môi trường khi cài lần đầu. Nếu đã có server/.env, giữ cấu hình của bạn. SQLite chạy cục bộ, không cần cài dịch vụ database. Lệnh db:setup sinh Prisma Client và áp dụng migration đã commit.

Mở <http://127.0.0.1:5173>. API nghe tại <http://127.0.0.1:3000>. Vite chuyển tiếp /api sang Express. Hai dịch vụ lắng nghe trên loopback theo mặc định.

## Kiểm tra

1. Tạo phòng với tên, trò và chế độ. Tải lại trang để kiểm tra phòng vẫn còn.
2. Mở một phòng, đổi tên hoặc trò, lưu và tải lại. Hủy sửa nếu chỉ muốn xem.
3. Thử lưu tên trống và tên dài hơn 80 ký tự. Giao diện báo lỗi ở form.
4. Xác nhận xóa. Phòng biến mất khỏi danh sách. GET theo ID cũ trả 404.

| Lệnh | Tác dụng |
|---|---|
| npm test | Kiểm thử CRUD và mã lỗi trên SQLite tạm |
| npm run lint | Kiểm tra TypeScript và TSX bằng ESLint |
| npm run build | Build client và server sau khi sinh Prisma Client |

Trên PowerShell, thay npm bằng npm.cmd nếu chính sách chặn script npm.ps1.

## API

| Phương thức | Đường dẫn | Thành công |
|---|---|---|
| GET | /api/rooms | 200 với danh sách |
| GET | /api/rooms/:id | 200 với phòng |
| POST | /api/rooms | 201 với phòng mới |
| PUT | /api/rooms/:id | 200 với phòng đã cập nhật |
| DELETE | /api/rooms/:id | 204 |

POST và PUT nhận JSON có name (tên sau khi cắt khoảng trắng dài 1–80 ký tự), game (CARO hoặc PICTIONARY) và visibility (PUBLIC hoặc PRIVATE). Dữ liệu sai trả 400 với khóa error. ID không tồn tại trả 404.

## Lỗi thường gặp

- Nếu Prisma báo thiếu bảng, kiểm tra cấu hình server/.env và chạy lại npm run db:setup.
- Nếu cổng 3000 bị chiếm, tắt tiến trình cũ. Có thể đổi PORT trong server/.env thành 3001 và đặt API_PROXY_TARGET=http://127.0.0.1:3001 trong shell trước khi chạy dev. PowerShell dùng `$env:API_PROXY_TARGET = 'http://127.0.0.1:3001'`.
- Nếu cổng 5173 bị chiếm, tắt tiến trình cũ hoặc chạy riêng client với `npm run dev -w client -- --port 5174` khi API đã chạy.
