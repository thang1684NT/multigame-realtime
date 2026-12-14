# Multigame Control Room — Mockup tĩnh giao diện quản trị

Bộ mockup HTML/CSS tĩnh (không gọi API, không đụng code ứng dụng) để duyệt hướng thiết kế lại khu vực quản trị trước khi triển khai vào `apps/client`.

## Mở xem

Mở trực tiếp bằng trình duyệt, không cần server:

- `dashboard.html` — Tổng quan vận hành
- `users.html` — Danh sách người dùng
- `user-detail.html` — Chi tiết người dùng (Nguyễn Hoàng Nam)

Ba trang liên kết qua lại bằng thanh điều hướng bên trái và các nút/link trong nội dung. Các mục chưa thuộc phạm vi 3 trang này hiển thị thông báo demo khi bấm.

## Tương tác có thể thử

- Sidebar: nhóm mục theo Tổng quan / Người chơi / Vận hành / Nội dung / Hệ thống, có huy hiệu đếm (báo cáo vi phạm, kháng cáo), thu thành rail icon ở màn hình ≤1180px, thành slide-over ở ≤820px.
- Command palette: bấm ô tìm kiếm trên topbar hoặc nhấn `Ctrl/Cmd + K`; lọc theo tên không dấu, di chuyển bằng `↑`/`↓`, mở bằng `Enter`, đóng bằng `Esc`.
- Dashboard: thẻ KPI có sparkline và delta, biểu đồ hoạt động có tooltip mẫu, panel “Cần xử lý” theo SLA, khối trận theo trò chơi, sức khỏe hệ thống và nhật ký quản trị gần đây.
- Người dùng: saved views (“Tất cả”, “Đang trực tuyến”, “Đang bị khóa”, “Mới hôm nay”, “Quản trị”), filter chips, chọn nhiều hàng để hiện thanh bulk action nổi, nút mắt mở drawer hồ sơ nhanh, menu `…` trên từng hàng, phân trang mẫu.
- Chi tiết người dùng: hero hồ sơ với dải số liệu (Elo, tổng trận, tỷ lệ thắng, số dư) và 5 tab — Tổng quan, Trận đấu, Nhật ký, Khóa & kháng cáo, Ví & giao dịch. Phần trận đấu và nhật ký giữ phân trang 5–8 dòng/trang tương ứng dữ liệu mẫu.
- Sao chép ID người dùng, ẩn dải cảnh báo SLA trên Dashboard, toast phản hồi cho các hành động mẫu.

## Hướng thị giác: Control Room tối

| Khía cạnh | Giá trị |
|---|---|
| Nền | Ink `#0b1020`, panel `#141b2d` / `#192238` |
| Hành động chính | Coral `#ff705e` |
| Dữ liệu/biểu đồ | Cyan `#5cc8ff`, lavender `#a78bfa` |
| Font | Be Vietnam Pro (đóng gói cục bộ trong `fonts/`, kèm giấy phép OFL) |
| Icon | Lucide, đóng gói trong `icons.js` |
| Bo góc | Card 14px, nút/ô nhập 8–9px |
| Mật độ | Chữ 11–13px cho nội dung vận hành, số liệu dùng tabular numerals |

Token nằm trong `control-room.css` (`:root`), có thể ánh xạ trực tiếp sang `apps/client/src/styles/admin.css` khi triển khai.

## Responsive

- ≥1920px: sidebar đầy đủ 254px, nội dung tối đa 1560px.
- ≤1180px: sidebar thu thành rail icon 76px; ≤960px ẩn ô command trên topbar, KPI chuyển 2 cột.
- ≤820px: sidebar thành slide-over có lớp phủ; ≤520px bảng người dùng ẩn cột vai trò/số dư/trận/hoạt động cuối, bảng trận ẩn Elo/thời lượng/thời gian để vừa màn hình.

Đã kiểm tra bằng Chromium headless ở 1920×1080, 1024×768 và 375×812 cho cả 3 trang: không tràn ngang toàn trang, không thiếu icon, không lỗi console. Ảnh chụp kiểm thử nằm ngoài repo (`.cache/design-shots/`).

## File

| File | Vai trò |
|---|---|
| `dashboard.html`, `users.html`, `user-detail.html` | Ba trang mockup |
| `control-room.css` | Token, shell, component và responsive |
| `mockup.js` | Tương tác tĩnh: palette, tab, drawer, chọn hàng, menu, toast |
| `icons.js` | Bộ icon Lucide đóng gói |
| `fonts/` | Font Be Vietnam Pro (woff2, subset Việt + Latin) và `OFL.txt` |

Dữ liệu trong mockup là dữ liệu mẫu minh họa, không phản ánh số liệu thật của hệ thống.
