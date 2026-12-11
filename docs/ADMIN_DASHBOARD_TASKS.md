# Task nâng cấp hệ thống quản trị Multigame

Ngày lập: 12/12/2026 · Trạng thái: TODO.

Yêu cầu: xây dựng khu vực quản trị có sidebar, dashboard thống kê, quản lý người dùng và các màn hình vận hành riêng. Tài liệu này là backlog triển khai; tính năng đã có được ghi riêng ở phần hiện trạng.

## 1. Hiện trạng đã kiểm tra

- `apps/client/src/features/admin/components/AdminPage.tsx` đang nằm trong layout của người chơi, dùng một trang với các tab Báo cáo, Nhật ký, Game & bộ từ, Mùa giải.
- `/api/admin/overview` trả tổng số account, tổng số trận, tối đa 100 báo cáo, 100 dòng audit và cấu hình. Tổng account hiện bao gồm tài khoản khách. Chưa có bộ lọc thời gian, chuỗi số liệu biểu đồ hoặc danh sách người dùng có phân trang.
- Backend đã có xử lý báo cáo, ẩn tin, khóa/mở khóa PLAYER, tạo mùa giải, bật/tắt game, quản lý bộ từ và từ cấm. Có phân quyền ADMIN/MODERATOR và audit cho một số thao tác; cần rà soát đủ từng endpoint.
- Chưa có API danh sách/chi tiết người dùng, quản lý vai trò trên giao diện, dashboard hoạt động hoặc danh sách phòng/trận dành cho quản trị.
- Admin từ `.env` đã hoạt động: cấu hình được đồng bộ khi khởi động, mật khẩu băm bằng bcrypt, đổi mật khẩu thu hồi phiên cũ. Giao diện quản lý người dùng phải thể hiện rõ tài khoản được quản lý bằng cấu hình máy chủ.

## 2. Bố cục và điều hướng đích

Tách `AdminLayout` với sidebar bên trái, thanh tiêu đề phía trên và vùng nội dung rộng. Tiếp tục dùng session/socket provider chung; đổi trang quản trị không làm mất phiên hoặc ngắt kết nối phòng đang tham gia.

Sidebar có các nhóm:

| Nhóm | Mục | URL | Quyền |
|---|---|---|---|
| Tổng quan | Dashboard | `/admin/dashboard` | ADMIN; MODERATOR xem số liệu phục vụ điều phối |
| Vận hành | Người dùng | `/admin/users` | ADMIN; MODERATOR chỉ xem thông tin cần cho xử lý vi phạm |
| Vận hành | Chi tiết người dùng | `/admin/users/:id` | Theo quyền trường dữ liệu và thao tác |
| Vận hành | Phòng đang hoạt động | `/admin/rooms` | ADMIN, MODERATOR |
| Vận hành | Trận đấu | `/admin/matches` | ADMIN, MODERATOR |
| Vận hành | Báo cáo vi phạm | `/admin/reports` | ADMIN, MODERATOR |
| Nội dung | Trò chơi | `/admin/games` | ADMIN |
| Nội dung | Bộ từ Pictionary | `/admin/word-sets` | ADMIN |
| Nội dung | Mùa giải | `/admin/seasons` | ADMIN |
| Hệ thống | Nhật ký quản trị | `/admin/audit` | ADMIN; MODERATOR theo phạm vi được phép |
| Hệ thống | Cấu hình | `/admin/settings` | ADMIN |

`/admin` chuyển đến `/admin/dashboard`. Sidebar có mục đang chọn, icon nhất quán, thu gọn trên desktop và drawer trên điện thoại. Cuối sidebar có thông tin tài khoản, liên kết về sảnh và đăng xuất.

### Quy chuẩn giao diện

- Dùng màu, typography, button, input, bảng và dialog của hệ thống; hỗ trợ cả sáng/tối. Không thêm nền trang trí hoặc bảng màu riêng cho admin.
- Desktop: sidebar khoảng 240–256 px, bản thu gọn khoảng 72 px. Nội dung ưu tiên bảng dữ liệu và khoảng cách dễ đọc.
- Header có tên trang, breadcrumb khi có cấp chi tiết, bộ lọc/thao tác phù hợp với trang đang xem. Ô tìm kiếm phải có chức năng thật.
- Bảng có header rõ, sort, phân trang, trạng thái tải/rỗng/lỗi và menu thao tác theo từng hàng. Trên màn hình nhỏ, cuộn trong vùng bảng hoặc đổi cách trình bày; toàn trang không tràn ngang.
- Bộ lọc, sort và trang hiện tại lưu trên URL; reload, chia sẻ link và back/forward giữ đúng trạng thái.
- Không hiển thị thao tác giả, biểu đồ số liệu mẫu hoặc nút chưa có backend. Thành công chỉ được báo sau khi server xác nhận thay đổi.

## 3. Board triển khai

P0 là đợt đầu cần nghiệm thu. P1 hoàn thiện vận hành. P2 triển khai khi dữ liệu nền và dịch vụ cần thiết đã sẵn sàng. S/M/L là độ lớn tương đối.

| ID | Ưu tiên | Task | Độ lớn | Phụ thuộc | Trạng thái |
|---|---|---|---|---|---|
| ADM-01 | P0 | AdminLayout, sidebar và các route con | M | — | TODO |
| ADM-02 | P0 | Chuẩn hóa quyền ADMIN/MODERATOR và hợp đồng API | M | — | TODO |
| ADM-03 | P0 | API thống kê và định nghĩa chỉ số | M | ADM-02 | TODO |
| ADM-04 | P0 | Dashboard tổng quan, biểu đồ và bộ lọc thời gian | M | ADM-01, ADM-03 | TODO |
| ADM-05 | P0 | API danh sách và chi tiết người dùng | M | ADM-02 | TODO |
| ADM-06 | P0 | Giao diện quản lý người dùng | L | ADM-01, ADM-05 | TODO |
| ADM-07 | P0 | Khóa/mở khóa, thu hồi phiên và quản lý vai trò | L | ADM-02, ADM-05, ADM-06 | TODO |
| ADM-08 | P0 | Hoàn thiện nhật ký quản trị | M | ADM-02, ADM-07 | TODO |
| ADM-09 | P1 | Quản lý phòng đang hoạt động | M | ADM-01, ADM-02 | TODO |
| ADM-10 | P1 | Tra cứu trận đấu, kết quả và replay | M | ADM-01, ADM-02 | TODO |
| ADM-11 | P1 | Quy trình xử lý báo cáo vi phạm | M | ADM-06, ADM-08 | TODO |
| ADM-12 | P1 | Quản lý game, bộ từ và bộ lọc chat | M | ADM-01, ADM-02, ADM-08 | TODO |
| ADM-13 | P1 | Quản lý mùa giải và cấu hình vận hành | M | ADM-01, ADM-02, ADM-08 | TODO |
| ADM-14 | P0/P1 | Kiểm thử quyền, dữ liệu và nghiệm thu UI theo từng đợt | M | Các task trong đợt | TODO |
| ADM-15 | P2 | Thống kê người dùng hoạt động, export và tác vụ bổ sung | L | ADM-03 đến ADM-14 | TODO |

## 4. Phạm vi và tiêu chí hoàn thành

### ADM-01 — Khung quản trị và sidebar

- [ ] Tạo `apps/client/src/app/layouts/AdminLayout.tsx`; chuyển các route admin ra khỏi `MainLayout` của người chơi.
- [ ] Tách dashboard/users/reports/audit/catalog/seasons/settings thành page riêng, tải theo route. Mỗi mục sidebar dẫn đến trang có chức năng tương ứng; triển khai đến đâu mở mục đó đến đó.
- [ ] Sidebar thu gọn có tooltip, active state và hỗ trợ bàn phím; drawer có focus trap, Escape và trả focus.
- [ ] Có trạng thái chờ phiên, phiên hết hạn, không đủ quyền và trang không tồn tại. Truy cập URL trực tiếp được kiểm tra quyền.

### ADM-02 — Quyền và hợp đồng API

- [ ] Lập ma trận endpoint/hành động cho ADMIN, MODERATOR, PLAYER và khách; backend kiểm tra quyền độc lập với việc ẩn menu ở frontend.
- [ ] ADMIN quản lý người dùng, vai trò, nội dung và cấu hình. MODERATOR xử lý báo cáo, ẩn chat, khóa/mở khóa PLAYER; không sửa vai trò, tài khoản quản trị hoặc cấu hình hệ thống.
- [ ] Chuẩn hóa schema query/body, trường được trả về, phân trang và lỗi 400/401/403/404/409. Không trả password hash, token, secret game hoặc giá trị `.env`.
- [ ] Danh sách dùng truy vấn DB có filter/sort/pagination; không tải 100 bản ghi rồi lọc cục bộ để mô phỏng toàn bộ dữ liệu.

### ADM-03 — Nền dữ liệu thống kê

- [ ] Tách API thống kê khỏi API danh sách báo cáo/audit; truy vấn độc lập để một biểu đồ lỗi không làm hỏng toàn dashboard.
- [ ] Định nghĩa rõ: tài khoản đăng ký (`isGuest=false`), khách, tài khoản mới, tài khoản đang khóa, trận IN_GAME/FINISHED/ABORTED, báo cáo chưa xử lý và phòng runtime đang hoạt động.
- [ ] Chỉ số online tính theo account đang có kết nối, loại trùng nhiều socket/tab. Không dùng số session còn hạn làm số người online. Khi nguồn presence không khả dụng, hiển thị chưa có dữ liệu.
- [ ] Hỗ trợ hôm nay, 7 ngày, 30 ngày, khoảng ngày tùy chọn, game và chế độ; thống nhất Asia/Bangkok, chuyển biên thời gian sang UTC khi truy vấn, khoảng đầu đóng/cuối mở.
- [ ] Trả chuỗi ngày có cả ngày bằng 0, thời điểm cập nhật và dữ liệu so sánh kỳ trước. Trận hủy không được cộng vào trận hoàn tất hoặc tỷ lệ thắng.
- [ ] Review index/migration Code First và kế hoạch truy vấn; không dùng thao tác reset/database push lên database đang vận hành.

### ADM-04 — Dashboard

- [ ] Các chỉ số chính: tài khoản đăng ký, người online, phòng hoạt động, trận hoàn tất trong kỳ, người dùng mới và báo cáo chờ xử lý.
- [ ] Biểu đồ người dùng mới và trận đấu theo ngày; phân bố trận theo game/chế độ. Tooltip, đơn vị và chú thích bằng tiếng Việt.
- [ ] Khu vực thao tác nhanh gồm báo cáo mới, người dùng mới và hoạt động quản trị gần đây; liên kết mở đúng danh sách với bộ lọc tương ứng.
- [ ] Có bộ lọc thời gian, nút làm mới và thời điểm cập nhật. Thống kê rỗng hiển thị 0 đúng nghĩa, lỗi nguồn dữ liệu hiển thị lỗi riêng.

### ADM-05 — API người dùng

- [ ] Danh sách tìm theo username/tên hiển thị/email; lọc vai trò, khách/đăng ký, trạng thái khóa, ngày tạo và online khi có nguồn dữ liệu đáng tin cậy.
- [ ] Sort theo trường cho phép, giới hạn kích thước trang, thứ tự ổn định có ID làm khóa phụ; không mất/lặp bản ghi giữa các trang.
- [ ] Chi tiết gồm hồ sơ, vai trò, trạng thái, ngày tham gia, điểm/rating theo game, tổng trận, lịch sử vi phạm và audit liên quan. Phân trang từng danh sách con.
- [ ] Trường nhạy cảm như email chỉ trả cho vai trò được phép. Các API sửa chỉ nhận danh sách trường cho phép.
- [ ] Trả cờ cho tài khoản được quản lý bằng cấu hình máy chủ để frontend thể hiện đúng giới hạn chỉnh sửa.

### ADM-06 — Giao diện người dùng

- [ ] Bảng có avatar, tên/username, email theo quyền, loại tài khoản, vai trò, trạng thái và ngày tạo; tìm kiếm có debounce, bộ lọc và phân trang thật.
- [ ] Trang chi tiết mở bằng URL, có thông tin hồ sơ, thống kê theo game, trận gần đây và lịch sử xử lý vi phạm.
- [ ] Form chỉnh sửa trường được phép có validation, thông báo xung đột và trạng thái đang lưu. Vai trò/trạng thái không được sửa qua form hồ sơ thông thường.
- [ ] Menu thao tác trên hàng dẫn tới xem chi tiết, chỉnh sửa, khóa/mở khóa, thu hồi phiên và đổi vai trò theo quyền.
- [ ] Tài khoản do cấu hình máy chủ quản lý có nhãn và giải thích rõ trường nào không thể sửa tại đây.

### ADM-07 — Thao tác người dùng và vai trò

- [ ] Khóa/mở khóa cần lý do; hỗ trợ thời hạn phù hợp với backend hiện có. Dialog nêu rõ người bị tác động và thời hạn trước khi gửi.
- [ ] Khóa tài khoản thu hồi phiên và ngắt socket liên quan; người bị khóa không thể tiếp tục gửi action. Mở khóa không khôi phục lại token cũ.
- [ ] ADMIN có thể tạo tài khoản PLAYER/MODERATOR và cập nhật vai trò theo ma trận quyền; mọi mật khẩu đều được băm, không ghi vào audit/log.
- [ ] Chặn tự khóa/tự hạ quyền không hợp lệ, thay đổi tài khoản admin do môi trường quản lý và việc làm mất ADMIN cuối cùng. Bảo vệ cả khi hai request xảy ra đồng thời.
- [ ] Cập nhật vai trò/trạng thái, thu hồi phiên cần thiết và ghi audit trong transaction phù hợp; thông báo realtime sau khi commit.
- [ ] Không xóa cứng người dùng hoặc lịch sử trận trong đợt này. Khóa tài khoản và quản lý quyền là luồng xử lý chính.

### ADM-08 — Audit

- [ ] Trang nhật ký có bộ lọc người thực hiện, hành động, đối tượng, thời gian và phân trang; hiển thị tên dễ đọc kèm ID tra cứu.
- [ ] Chi tiết có thời điểm, lý do, kết quả và thay đổi trước/sau của trường cho phép. Che thông tin nhạy cảm; không lưu mật khẩu, hash mật khẩu hoặc session token.
- [ ] Bổ sung audit còn thiếu khi thay đổi mùa giải, cấu hình, người dùng và nội dung. Thay đổi nghiệp vụ thất bại không được ghi nhận là thành công.
- [ ] Nhật ký chỉ được đọc trên giao diện quản trị, không có nút sửa/xóa lịch sử audit.

### ADM-09 — Phòng đang hoạt động

- [ ] Liệt kê mã/tên phòng, game, chế độ, trạng thái, số người, chủ phòng và thời gian hoạt động; filter/tìm kiếm, cập nhật có thời điểm.
- [ ] Chi tiết có người chơi/khán giả, trạng thái kết nối và trận liên quan; không trả mật khẩu phòng hoặc đáp án Pictionary đang kín.
- [ ] Nếu bổ sung đóng phòng/đưa người vi phạm ra khỏi phòng: bắt buộc lý do, xác nhận, audit và thông báo cho thành viên. Xử lý trận đang diễn ra theo chính sách ABORTED/kết quả đã chốt, không tự cộng Elo.

### ADM-10 — Trận đấu

- [ ] Tra cứu theo người chơi, mã phòng, game, chế độ, trạng thái và thời gian; phân trang từ `MatchRecord`/membership.
- [ ] Chi tiết có người tham gia, kết quả/lý do, thời điểm, cấu hình, rating change và replay sẵn có.
- [ ] Phân biệt trận đang diễn ra, hoàn tất và bị hủy. Dữ liệu replay thiếu có thông báo; không có thao tác sửa trực tiếp người thắng hoặc Elo.

### ADM-11 — Báo cáo vi phạm

- [ ] Bảng báo cáo có trạng thái, loại/đối tượng, người gửi và thời gian; filter/phân trang server, trang hoặc drawer chi tiết có ngữ cảnh.
- [ ] Luồng tiếp nhận → xem xét → đã xử lý/bỏ qua có ghi chú, người xử lý và lịch sử. Ràng buộc chuyển trạng thái ở backend.
- [ ] Từ báo cáo mở đúng người dùng/phòng/trận; thao tác ẩn tin/khóa tài khoản dùng chung các luồng đã có, không sao chép logic xử lý.
- [ ] Xử lý hai quản trị viên thao tác cùng báo cáo: cảnh báo dữ liệu đã đổi, không báo thành công sai hoặc áp dụng hình phạt lặp.

### ADM-12 — Nội dung và game

- [ ] Màn game hiển thị tên, trạng thái bật/tắt và số liệu liên quan; làm rõ tác động với ván đang chơi khi thay đổi trạng thái.
- [ ] Bộ từ có danh sách, tìm kiếm, xem/sửa nội dung, số từ và kiểm tra từ trùng/không hợp lệ; kế thừa giới hạn backend hiện có.
- [ ] Từ cấm có form quản lý dễ đọc, validation và audit. Rà soát để quyền sửa chỉ dành cho ADMIN theo ADM-02.
- [ ] Thao tác lưu có thông báo thành công/lỗi, tải lại dữ liệu đúng và không làm mất thay đổi chưa lưu khi vô tình chuyển trang.

### ADM-13 — Mùa giải và cấu hình

- [ ] Danh sách mùa sắp diễn ra/đang diễn ra/đã kết thúc; tạo/chỉnh sửa trong phạm vi cho phép, kiểm tra ngày và chống chồng thời gian.
- [ ] Cấu hình chỉ hiển thị mục có API và thực sự ảnh hưởng hệ thống. Phân biệt cấu hình có hiệu lực ngay và cấu hình cần khởi động lại.
- [ ] Không đưa database password, Redis URL, thông tin đăng nhập admin hoặc file `.env` vào màn cấu hình web.
- [ ] Mọi thay đổi có kiểm tra quyền, validation, audit và hướng xử lý khi lưu thất bại.

### ADM-14 — Kiểm thử và nghiệm thu

- [ ] Kiểm thử gọi API trực tiếp với từng vai trò, account bị khóa, phiên hết hạn và payload cố sửa trường ngoài quyền.
- [ ] Kiểm thử phân trang vượt 100 bản ghi, sort có giá trị trùng, lọc nhiều điều kiện và thống kê ở biên ngày/múi giờ.
- [ ] Kiểm thử khóa/thu hồi phiên tác động đúng HTTP/socket; đổi vai trò không làm mất ADMIN cuối cùng; admin từ môi trường giữ đúng chính sách.
- [ ] E2E: đăng nhập admin → sidebar → dashboard/bộ lọc → tìm người dùng → xem chi tiết → khóa/mở khóa → kiểm tra audit; moderator không vào được trang cấu hình.
- [ ] Nghiệm thu desktop 1366/1920, tablet 1024 và mobile 375; sáng/tối, bàn phím, drawer/sidebar, menu hàng, bảng dài và dialog.
- [ ] Build/lint/test phù hợp chạy qua; lưu ảnh UI cuối cùng và cập nhật tài liệu triển khai. Không đánh dấu DONE khi mới dựng giao diện với dữ liệu mẫu.

### ADM-15 — Mở rộng sau khi hoàn thành nền

- [ ] Người dùng hoạt động theo ngày/tuần/tháng cần nguồn sự kiện hoạt động rõ ràng hoặc trường/aggregate mới; không suy diễn từ `updatedAt` hồ sơ hoặc session tạo mới.
- [ ] Export CSV có giới hạn, đúng bộ lọc/quyền và xử lý ô có thể bị hiểu thành công thức.
- [ ] Đặt lại mật khẩu qua luồng có xác minh/token một lần khi có dịch vụ cần thiết; không cung cấp chức năng xem mật khẩu hiện tại.
- [ ] Thao tác hàng loạt chỉ bổ sung khi có nhu cầu, giới hạn phạm vi và hiển thị đầy đủ đối tượng trước xác nhận.

## 5. API cần bổ sung

Các URL dưới đây là hợp đồng dự kiến, chưa phải endpoint đã triển khai. Giữ các endpoint hiện có hoạt động trong quá trình chuyển giao.

| API dự kiến | Mục đích |
|---|---|
| `GET /api/admin/stats` | Tổng quan, chuỗi thời gian và so sánh kỳ |
| `GET /api/admin/users` | Tìm/lọc/sort/phân trang người dùng |
| `POST /api/admin/users` | ADMIN tạo tài khoản theo phạm vi cho phép |
| `GET /api/admin/users/:id` | Chi tiết hồ sơ và tóm tắt hoạt động |
| `PATCH /api/admin/users/:id` | Sửa trường hồ sơ được phép |
| `PATCH /api/admin/users/:id/role` | Đổi vai trò có kiểm tra ADMIN cuối cùng |
| `POST /api/admin/users/:id/revoke-sessions` | Thu hồi phiên của người dùng |
| `GET /api/admin/rooms` | Tra cứu phòng runtime |
| `GET /api/admin/rooms/:code` | Chi tiết phòng đã lọc dữ liệu kín |
| `GET /api/admin/matches` | Tra cứu trận theo bộ lọc |
| `GET /api/admin/matches/:id` | Chi tiết kết quả/replay dành cho quản trị |
| `GET /api/admin/reports` | Báo cáo có phân trang server |
| `GET /api/admin/reports/:id` | Chi tiết và lịch sử xử lý |
| `GET /api/admin/audit` | Nhật ký có filter/phân trang |
| `GET /api/admin/audit/:id` | Chi tiết một hành động |
| `GET /api/admin/seasons` | Danh sách mùa giải |
| `PATCH /api/admin/seasons/:id` | Cập nhật mùa trong phạm vi cho phép |

Tái sử dụng và hoàn thiện các API ban, report update, hide message, catalog, words, chat-filter và tạo season đang có. Việc quản lý cấu hình cần API đọc/ghi theo danh sách khóa cho phép; chốt hợp đồng cụ thể trong ADM-13.

## 6. Thứ tự bàn giao

1. ADM-01 và ADM-02: khung quản trị, điều hướng và ma trận quyền.
2. ADM-03 đến ADM-06: dashboard số liệu thật và tra cứu người dùng.
3. ADM-07, ADM-08 và kiểm thử P0 của ADM-14: thao tác người dùng an toàn, audit và nghiệm thu đợt đầu.
4. ADM-09 đến ADM-13 và kiểm thử P1: phòng, trận, moderation, nội dung và cấu hình vận hành.
5. ADM-15: các phần mở rộng theo nhu cầu và dữ liệu/dịch vụ đã sẵn sàng.

Mỗi task khi bắt đầu cần ghi người thực hiện; khi hoàn tất cập nhật checklist, bằng chứng kiểm thử và ảnh UI tương ứng. Không đặt ngày hoàn thành cố định trước khi chốt thiết kế và dữ liệu của đợt triển khai.
