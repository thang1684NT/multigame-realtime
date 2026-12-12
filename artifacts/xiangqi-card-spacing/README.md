# Khoảng cách card kỳ thủ

Tăng khoảng cách hai card với bàn từ 8px lên 16px bằng token `--space-4`.

[Kết quả](results.json): 8/8 tổ hợp đạt, gồm 1366×768, 1920×1080, 1100×768, 375×812 ở chế độ thường và mở rộng. Desktop có khoảng cách 16px hai phía; mobile giữ thứ tự đối thủ/bàn/mình. Không tràn ngang, đủ 90 giao điểm, Escape thu gọn hoạt động và không lỗi JavaScript. Client production build đạt.

- [Desktop](1366.png) · [Desktop mở rộng](1366-expanded.png)
- [Mobile 375px](375.png) · [Mobile mở rộng](375-expanded.png)

Script: `.cache/qa/xiangqi-card-spacing-review.mjs`, chạy hai người chơi qua app local tại cổng 5179. Các ảnh trước trong `artifacts/xiangqi-match-upgrade/` dùng khoảng cách cũ 8px.
