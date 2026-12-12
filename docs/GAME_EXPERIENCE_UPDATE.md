# Cờ vua & Caro: giao diện và điều hướng

Branch: `feat/game-navigation-spectator`, tách từ `development`.

## Hành vi đã cập nhật

- Nút tìm trận Cờ vua Ranked giữ gradient tím/xanh khi hover, nhấn và focus bàn phím.
- Tìm trận chỉ còn trạng thái, thời gian chờ, game/thể thức và hủy; lỗi hủy được hiển thị và có thể thử lại.
- Kết quả ưu tiên kết quả ván, Elo sau trận và mức thay đổi. Casual có sẵn sàng chơi lại; Ranked ghép đối thủ mới với cùng thể thức; có thu gọn kết quả và rời về sảnh.
- Bot được gán nickname ngẫu nhiên, không trùng người chơi trong phòng. Tên và thông tin đối thủ trong phòng không hiển thị BOT; định danh nội bộ vẫn được giữ để engine và tính Elo hoạt động đúng.
- Phòng Cờ vua/Caro tự tạo chỉ có Casual. Server từ chối yêu cầu Ranked tự tạo hoặc đổi cấu hình sang Ranked; tìm trận xếp hạng vẫn hoạt động. Vẫn có thể thêm bot luyện tập tại phòng chờ.
- Fullscreen dùng API trình duyệt, mở rộng bàn và ẩn sidebar. Đồng hồ, người chơi, đề nghị hòa/đầu hàng và nút thoát vẫn dùng được. Phím Escape đồng bộ lại trạng thái giao diện.
- Danh sách phòng có trận công khai đang diễn ra với nút **Xem trận**. Mã phòng và liên kết `?spectate=1` hỗ trợ xem trận riêng tư khi phòng cho phép.
- Khán giả chuyển góc nhìn Trắng/Đen hoặc X/O; bàn, skin và khung người chơi theo người được chọn. Server chặn khán giả đánh cờ hoặc thay đổi ván. Rời xem không hiện xác nhận xử thua.
- Back dùng trang xuất phát thực tế, giữ query chế độ, dùng lịch sử khi trang trước còn hợp lệ và thay thế bằng trang dự phòng khi truy cập trực tiếp. Tạo/vào phòng không đẩy hai bản ghi lịch sử từ cả socket và phản hồi lệnh. Nút Back có mặt cả trên màn hình nhỏ.
- Tải lại sảnh khi còn trong phòng giữ nguyên trang đang mở; server phân biệt phòng được khôi phục phiên với phòng vừa ghép trận. Mở lại phòng từ một sảnh khác sẽ Back về đúng sảnh đó.
- Kết quả Elo Caro được trả về ngay sau trận và khôi phục từ bản ghi đã lưu, không cộng điểm hai lần khi snapshot ghi trước.

## Chạy và kiểm tra

Theo yêu cầu hiện tại, bản xem trước dùng Supabase PostgreSQL và Redis từ cấu hình `.env` sẵn có của project. API ở cổng 3016, giao diện ở cổng 5186; namespace `game-navigation-spectator` tách trạng thái phòng chạy trong RAM/snapshot khỏi bản chạy chính. File `.env` của worktree được Git ignore.

Chạy API từ thư mục worktree:

```powershell
npm run dev -w server
```

Đoạn lệnh sau dành cho môi trường kiểm thử SQLite riêng khi cần:

```powershell
npm ci
npx prisma generate --schema apps/server/prisma/schema.prisma
$env:LOCAL_TEST_DATABASE = '1'
$env:DATABASE_URL = 'file:./ux-preview.db'
npm run db:test:setup -w server
$env:PORT = '3016'
$env:ALLOWED_ORIGINS = 'http://127.0.0.1:5186'
npx tsx watch apps/server/src/main.ts
```

Terminal khác:

```powershell
$env:VITE_PORT = '5186'
$env:API_PROXY_TARGET = 'http://127.0.0.1:3016'
npm run dev -w client
```

Kiểm tra: `npm test`, `npm run build`, `npm run lint`, `npm run test:e2e`.
Stockfish cần được cài bằng `npm run bot:setup` hoặc trỏ `STOCKFISH_PATH` tới binary đã có để kiểm tra ghép bot. Vite tách cache theo cổng để bản xem trước và E2E chạy đồng thời không dùng chung module đã tối ưu.

Kịch bản bổ sung: `e2e/game-experience.spec.ts` chạy hai người chơi và một khán giả cho từng game, kiểm tra hướng bàn, skin của từng phía, quyền chỉ xem, mở rộng bàn khi fullscreen, Back/resume, tải lại và giao diện 375px trong cả hai theme. Ảnh kiểm tra được tạo trong `artifacts/`.

## Kết quả kiểm tra ngày 12/12/2026

- Server: 108/108 bài; client: 39/39 bài.
- 11 kịch bản E2E đã qua kiểm tra. Các kịch bản chịu ảnh hưởng được chạy lại sau khi sửa khôi phục phiên, Escape và thao tác focus/hủy hàng đợi.
- Build server/client, ESLint và `git diff --check`: đạt.
- Kiểm tra thêm bằng trình duyệt: tìm/hủy trận, nickname bot, kết quả ván, Back và thẻ kết quả đầy đủ trong chiều rộng 375px.
- Checkout `development` ban đầu không bị chỉnh sửa. Bản xem trước ở `http://127.0.0.1:5186` dùng API cổng 3016, hiện kết nối Supabase và Redis theo yêu cầu. Đã xác nhận PostgreSQL kết nối được, Redis trả PONG và giao diện khôi phục kết nối thành công.

## Điều chỉnh bàn chơi và chat theo phản hồi

- Bàn mặc định tính theo vùng chơi thực tế, tăng từ khoảng 468px lên hơn 600px ở màn hình 1366×768. Loại bỏ quy tắc kích thước cũ trong stylesheet hiệu ứng skin đã ghi đè bố cục.
- Hai card người chơi nằm sát hai bên bàn, rộng hơn và hiển thị username/nickname thay cho họ tên tài khoản. Khách và bot giữ nickname đang dùng trong trận.
- Card desktop dùng cùng chiều cao và các hàng cố định cho danh tính, đồng hồ, thanh lượt và quân đã ăn. Tên chơi/hạng giữ một dòng; tên dài rút gọn bằng dấu ba chấm. Huy hiệu hạng có cỡ chữ riêng, không kế thừa cỡ chữ tên người chơi. Quân đã ăn nằm ngay sau trạng thái lượt thay vì bị đẩy xuống đáy card.
- Đề nghị hòa/đầu hàng nằm lại trong sidebar khi chơi thường. Fullscreen chỉ hiện icon bắt tay/cờ trắng sát nút chat ở góc phải dưới, có nhãn truy cập và tooltip. Chấp nhận hòa, xác nhận đầu hàng và thông báo lỗi vẫn hoạt động.
- Menu quản lý đối thủ nằm trực tiếp trên card và trên lớp đồng hồ/skin, tránh nội dung bị đè lên như trước. Escape đóng menu, thao tác tắt/mở chat giữ nguyên quyền của chủ phòng.
- Tiêu đề trận xếp hạng rút còn tên game và thể thức, bỏ dòng chế độ trùng lặp.
- Fullscreen giữ bàn vuông và chừa chỗ cho khung skin, không cắt hàng cuối. Chat thu gọn ở góc phải dưới; tin mới hiện 4 giây rồi ẩn, giữ số chưa đọc và toàn bộ lịch sử khi mở chat. Escape đóng chat trước, sau đó mới thoát fullscreen.
- Bổ sung hai bài client kiểm tra thời gian ẩn, tin chưa đọc và lọc tin của mình/hệ thống. Kịch bản E2E mới kiểm tra nickname, vị trí card, đủ 64 ô, khung skin và gửi/nhận chat thật ở 1366×768, 1920×1080, 1536×864, 375×812, 844×390.
- Trước chỉnh sửa cuối: 39 bài client, build client, ESLint và 7 kịch bản E2E đạt; bao gồm Cờ vua, Caro, khán giả, Back, chơi lại, giao diện di động và chat fullscreen. Sau đó đã sửa xung đột cột grid cũ và dành hàng riêng cho trạng thái sẵn sàng sau trận; không chạy thêm bộ test theo yêu cầu người dùng.
