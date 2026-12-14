# Căn giữa card kỳ thủ theo chiều dọc

Tâm từng card ngang với tâm bàn ở desktop, kể cả khi tên dài khiến hai card khác chiều cao. Quân đã ăn nằm dưới card; khoảng ngang với bàn vẫn là 16px.

[Kết quả](results.json): **10/10 tổ hợp đạt**, gồm năm viewport 1366×768, 1920×1080, 1100×768, 1080×768, 375×812 ở chế độ thường và mở rộng. Tâm card desktop lệch tâm bàn dưới 1px; phần quân đã ăn không chồng card hoặc vượt khung chơi. Mobile giữ thứ tự đối thủ/bàn/mình. Không tràn ngang, đủ 90 giao điểm, Escape thu gọn và không lỗi JavaScript. Client production build đạt.

- [Desktop](1366.png) · [Desktop mở rộng](1366-expanded.png)
- [Desktop hẹp 1100px](1100.png) · [Mở rộng](1100-expanded.png)
- [Mobile 375px](375.png) · [Mobile mở rộng](375-expanded.png)

Script `.cache/qa/xiangqi-card-centering-review.mjs` dùng hai người chơi qua app local tại cổng 5179. Evidence `xiangqi-card-spacing` ghi nhận lượt tăng khoảng ngang trước khi căn tâm dọc.
