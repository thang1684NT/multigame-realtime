# Kịch bản Demo MVP Checkpoint (5 phút = 3 phút Demo Live + 2 phút Góp ý)

## Checklist chuẩn bị 10 phút trước khi demo
- [ ] Khởi động `npm.cmd run dev` tại `D:\Workspace\AI_Course\Lab6`, mở sẵn 3 cửa sổ/tab trình duyệt đặt cạnh nhau ở `http://127.0.0.1:5173`.
- [ ] Phóng to trình duyệt (`Ctrl +`) lên `110–125%`, tắt thông báo Windows/Zalo/Messenger và đóng các tab không liên quan.
- [ ] Chuẩn bị sẵn 3 phòng mẫu tiếng Việt tự nhiên trong tab **Cấu hình phòng (M1)** (*"Hội bạn K19 đánh Caro"*, *"Vẽ đoán chữ lớp CNTT"*, *"Giao lưu cuối tuần"*) — không dùng tên `"test"` hay `"asdf"`.
- [ ] Chạy nháp trọn luồng 2 lần trước giờ lên trình bày và quay sẵn 1 clip dự phòng `≤ 60 giây` phòng sự cố máy/mạng.

---

## Kịch bản trình bày 3 phút

| Thời lượng | Nội dung | Lời dẫn gợi ý |
|---|---|---|
| **0:00 – 0:20** | **Người dùng & vấn đề (1 câu)** | *"Nhóm sinh viên 3–8 người muốn chơi nhanh Caro hoặc vẽ đoán chữ với bạn bè từ xa nhưng thường phải đổi nhiều trang web và gửi lại link mỗi khi đổi trò; Multigame gom cả hai trò vào chung một phòng bằng mã 6 ký tự."* |
| **0:20 – 1:10** | **Luồng 1: Sảnh chơi mới + Vào phòng bằng mã + Chat (`US-02`, `US-06`)** | 1. Chỉ nhanh lưới thẻ Option B kèm bộ lọc `Caro / Vẽ đoán chữ` ở màn hình chính.<br>2. Tab 1 (`Khánh Hòa`) tạo phòng **Caro**, sao chép mã 6 ký tự.<br>3. Tab 2 (`Minh Anh`) nhập mã vào phòng → cả 2 tab cập nhật danh sách thành viên và nhắn tin qua lại ngay lập tức. |
| **1:10 – 1:55** | **Luồng 2: Chơi Caro 15×15 đồng bộ (`US-03`)** | 1. Chủ phòng bấm **Bắt đầu ván Caro** → bàn `15×15` hiện trên cả 2 tab.<br>2. Đánh luân phiên X/O, cố tình bấm vào ô đã đánh hoặc đánh sai lượt để cho thấy máy chủ chặn ngay; tạo 5 quân liên tiếp để hiển thị đường thắng & nút **Chơi lại**. |
| **1:55 – 2:35** | **Luồng 3: Vẽ đoán chữ Pictionary + DB thật (`US-04`, `US-01`)** | 1. Chuyển sang phòng 3 tab chơi **Vẽ đoán chữ**: chỉ Tab 1 thấy từ khóa bí mật và vẽ trên canvas, Tab 2 gõ đáp án không dấu được cộng điểm mà không lộ đáp án trên Tab 3.<br>2. Lướt nhanh tab **Cấu hình phòng (M1)** và bấm **F5** chứng minh dữ liệu lưu thật trong SQLite. |
| **2:35 – 3:00** | **Bước tiếp theo (1 câu)** | *"Tuần tới nhóm sẽ rà soát bảo mật mã nguồn, hoàn thiện xử lý rớt mạng/chuyển quyền chủ phòng kèm thông báo (`US-05`) và bổ sung đăng nhập + bảng xếp hạng."* |
