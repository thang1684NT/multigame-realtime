# Cập nhật Cờ tướng, Giải trí Cờ vua và Back

- Cờ tướng có hiệu ứng khai cuộc 3–2–1, bot xếp hạng sau 15 giây, nickname ngẫu nhiên và giữ cơ chế tính Elo hiện có.
- Bàn mặc định lớn hơn, sidebar rộng hơn; bỏ tọa độ a–i. Hòa/đầu hàng nằm ở cụm riêng trên đối thủ; thông tin bàn, xoay bàn và âm thanh nằm trên người chơi.
- Giải trí Chess chia hai khối người/máy, dùng màu và huy hiệu của giao diện Ranked. Có tám hạng máy và Elo 500–3000 tùy chỉnh.
- Đồng hồ đã chọn áp dụng cho phòng tự tạo, luyện bot và ghép người. Queue Casual Chess chỉ ghép cùng tổng thời gian, cộng giây và thời gian lượt; payload tùy chỉnh không được áp dụng vào Ranked.

Đồng hồ đấu thường của cả cờ vua và cờ tướng:

| Thể thức | Đồng hồ | Giới hạn mỗi nước | Elo |
| --- | --- | --- | --- |
| Siêu chớp | 2+1 | Không | Không |
| Cờ chớp | 5+2 | Không | Không |
| Cờ nhanh (mặc định, luật hệ thống) | 20+0 | 60 giây | Không |
| Cờ tiêu chuẩn | 60+30 | Không | Không |
| Tùy chỉnh | 0,5–90 phút, cộng 0–60 giây | Mặc định tắt; tùy chọn 10–300 giây | Không |

Ô giới hạn mỗi nước chỉ hiện trong thể thức Tùy chỉnh. Chọn preset luôn lấy giới hạn của preset, không giữ giá trị tùy chỉnh cũ. Tạo phòng và cài đặt phòng dùng cùng bộ thể thức; phòng Cờ nhanh 20+0 xử thua khi hết 60 giây/nước. Long 20+0 ở cờ vua xếp hạng cũng áp dụng giới hạn này, các pool xếp hạng còn lại giữ đồng hồ riêng.

- Bỏ footer khẩu hiệu/Lịch sử. Lịch sử nằm trong menu tài khoản; header các trang nội bộ có nút Back dùng lịch sử thực tế.
- Giữ tham số chế độ, biến thể, thể thức và tùy chỉnh khi đổi tab hoặc quay lại. Loại bỏ điều hướng phòng lặp ở XiangqiHub và lặp trang sảnh khi tìm trận Ranked tiếp theo.

Đã kiểm tra build client/server, ESLint; các bài kiểm tra riêng cho mốc 15 giây, nickname, queue đồng hồ và Back dùng SQLite/jsdom, không tác động dữ liệu cloud. Xem trực tiếp giao diện desktop 1366px và mobile 375px, không có tràn ngang; Back Lịch sử → phòng → sảnh hoạt động. Preview vẫn dùng Supabase tại cổng client 5183/API 3013.
