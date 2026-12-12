# Cờ Tướng — QA giao diện ngày 12/12/2026

Background tối/sáng do người dùng cung cấp; theme chỉ áp dụng sảnh/phòng/dialog Cờ Tướng. Kết quả hiện hành và giới hạn kiểm thử: [IMPLEMENTATION_STATUS.md](../../docs/IMPLEMENTATION_STATUS.md).

## Xem giao diện

- Sảnh Giải trí: [tối desktop](casual-dark-1366.png), [sáng desktop](casual-light-1366.png), [tối 375px](casual-dark-375.png).
- Xếp hạng và chín huy hiệu: [tối desktop](ranked-dark-1366.png), [sáng 375px](ranked-light-375.png), [tài khoản sau một ván](ranked-account-hidden-dark-375.png).
- Phòng: [Cờ Úp tối desktop](room-hidden-dark-1366.png), [Cờ Úp sáng tablet](room-hidden-light-768.png), [Cờ Ngửa sáng 375px](room-open-light-375.png), [Ranked tối 375px](ranked-room-hidden-dark-375.png).
- Đối chiếu theme: [Homepage](homepage-system.png), [Chess](chess-system.png).
- Bố cục trận theo Chess: [ảnh và số đo desktop/tablet/mobile](../xiangqi-room-layout/README.md).

## Kết quả có cấu trúc

- [visual-results.json](visual-results.json): 18 tổ hợp tab/theme/viewport và Homepage/Chess; không tràn ngang, không lỗi JavaScript.
- [interaction-results.json](interaction-results.json): OPEN/HIDDEN AI, skin, xoay chính diện, reconnect, đầu hàng, HIDDEN capture riêng tư, khán giả, chat, hòa và reduced motion.
- [ranked-results.json](ranked-results.json): tab bàn phím, radio biến thể, fallback bot, nhãn rank, responsive sidebar, hộp xác nhận, lưu Elo, reload, tìm trận mới và Elo riêng mỗi biến thể.

Các lượt trên dùng API local/SQLite và Chromium trên D. Full E2E trong `e2e/` chưa chạy lại sau redesign; file gốc vẫn giữ các assertions giao diện cũ. Lint, production build và 33/33 client test đã đạt. Không deploy cloud trong lượt này.
