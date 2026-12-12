# Cập nhật Cờ tướng, Giải trí Cờ vua và Back

- Cờ tướng có hiệu ứng khai cuộc 3–2–1, bot xếp hạng sau 15 giây, nickname ngẫu nhiên và giữ cơ chế tính Elo hiện có.
- Bàn mặc định lớn hơn, sidebar rộng hơn; bỏ tọa độ a–i. Hòa/đầu hàng nằm ở cụm riêng trên đối thủ; thông tin bàn, xoay bàn và âm thanh nằm trên người chơi.
- Giải trí Chess chia hai khối người/máy, dùng màu và huy hiệu của giao diện Ranked. Có tám hạng máy và Elo 500–3000 tùy chỉnh; đồng hồ Blitz/Rapid/Long hoặc tùy chỉnh.
- Đồng hồ đã chọn áp dụng cho phòng tự tạo, luyện bot và ghép người. Queue Casual Chess chỉ ghép cùng tổng thời gian, cộng giây và thời gian lượt; payload tùy chỉnh không được áp dụng vào Ranked.
- Bỏ footer khẩu hiệu/Lịch sử. Lịch sử nằm trong menu tài khoản; header các trang nội bộ có nút Back dùng lịch sử thực tế.
- Giữ tham số chế độ, biến thể, thể thức và tùy chỉnh khi đổi tab hoặc quay lại. Loại bỏ điều hướng phòng lặp ở XiangqiHub và lặp trang sảnh khi tìm trận Ranked tiếp theo.

Đã kiểm tra build client/server, ESLint; các bài kiểm tra riêng cho mốc 15 giây, nickname, queue đồng hồ và Back dùng SQLite/jsdom, không tác động dữ liệu cloud. Xem trực tiếp giao diện desktop 1366px và mobile 375px, không có tràn ngang; Back Lịch sử → phòng → sảnh hoạt động. Preview vẫn dùng Supabase tại cổng client 5183/API 3013.
