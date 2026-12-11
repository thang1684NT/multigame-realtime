# Trạng thái UI ngày 11/12/2026

## Đã triển khai

- Trang chủ bento phủ toàn màn hình, artwork riêng cho Chess/Caro/Pictionary, Dark/Light lưu lựa chọn.
- Dropdown chọn trong form và menu tài khoản có UI riêng; keyboard/Escape, disabled options và FormData được kiểm tra.
- URL riêng cho lobby/phòng/auth/friends/profile/rank/history/notification/admin; provider giữ socket qua điều hướng.
- Tạo/join/password/lock/invite, room settings, social và các trang phụ dùng giao diện mới, thao tác bổ sung qua dialog.
- Header phòng rút còn 44px trên desktop. Chat cuộn trong khung; có tab nước đi.
- Hai người sẵn sàng sau kết quả thì server tự bắt đầu ván tiếp. Hiệu ứng chữ sẵn sàng, bắt đầu ván, thắng/thua và hòa.
- Caro/Chess có giới hạn lượt server, mặc định 30 giây; host chọn 15/30/60/120 giây trong cài đặt. Clock tổng nằm cạnh người chơi.
- Chess: bàn khoảng 636px tại 1366×768, SVG quân cờ có chiều sâu, không có tọa độ trong ô, legal move/last move/chiếu tướng và hiệu ứng ăn quân.
- Đồng hồ/thao tác/lỗi Chess ở cột phải cạnh chat. Quân đã ăn nằm ở hai hông bàn desktop; mobile thành hai dải sát bàn. Chỉ liệt kê quân từng người đã ăn từ PGN, bao gồm en passant; không suy ra từ quân thiếu trên bàn.
- Phong cấp mở dialog tại thời điểm tốt tới hàng cuối, cho chọn Hậu/Xe/Tượng/Mã.

## Bằng chứng hiện tại

- `npm test`: 58 server + 11 client = 69 bài đạt.
- Playwright: 5 luồng đạt: Caro/rematch, Pictionary/private secret/rematch, account/Chess/checkmate/reload/history, mobile/keyboard/theme và Chess capture/check/layout/socket persistence.
- `npm run lint`, `npm run build`: đạt. Dependency audit: 0 vulnerability.
- `npm run db:status`: cả sáu migration đã áp dụng; PostgreSQL connected, Redis TLS PONG.
- 1366×768: Chess board/controls nhìn trong một màn, không cuộn toàn trang; 375px không tràn ngang.
- Ảnh thực tế: `docs/ui/qa/chess-large-dark-1366.png`, `chess-large-light-1366.png`, `chess-large-light-375.png` và các ảnh Caro trong cùng thư mục.

## Chưa nghiệm thu

- Gate độ giống lobby 95% chưa có kết quả SSIM/baseline/diff đầy đủ. Yêu cầu mới phủ toàn màn hình đã thay đổi khung trình bày so với ảnh lobby ban đầu. Không coi build/test xanh là chứng minh giống 95%.
- Chưa có screenshot/diff đầy đủ mọi màn tại mọi viewport 390/768/1280/1440, kiểm tra contrast toàn ứng dụng và các luồng social/admin bằng trình duyệt.
- Các task durability, fairness, bot worker/load/ops và retention trong backlog hệ thống vẫn cần làm theo phạm vi riêng.
