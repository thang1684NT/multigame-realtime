# PRD v1 – Phòng chơi game đa người real-time

Tài liệu yêu cầu sản phẩm (PRD v1) đã chốt cho đồ án nhóm. Các tình huống dưới đây là walkthrough từ góc nhìn người chơi làm cơ sở cho các mốc triển khai M1–MVP.

## 1. Mục tiêu

Giúp nhóm 3–8 sinh viên nói tiếng Việt chơi Caro hoặc vẽ đoán chữ cùng bạn bè từ xa trong một phòng. Người đến sau có thể vào từ mã phòng và biết cả nhóm đang ở bước nào.

| Tình huống từ góc nhìn người chơi | Điểm vướng dự kiến | Cách kiểm chứng |
|---|---|---|
| Bốn người đang chơi vẽ đoán chữ, sau đó hai người muốn chơi Caro | Nếu phải đổi trang hoặc gửi link mới, người đến sau dễ vào nhầm chỗ | Cho một nhóm thử vào bằng mã và đổi trò. Ghi thời gian để tất cả tìm đúng phòng |
| Tôi nhận được mã khi ván đã bắt đầu | Nếu màn hình chờ không nói ván đang chơi, tôi không biết có cần chờ hay mã đã sai | Thử vào lúc phòng đang chờ và lúc đang chơi. Hỏi người thử mô tả trạng thái họ thấy |
| Mạng của chủ phòng ngắt giữa chừng | Người còn lại không biết ai có quyền bắt đầu lại hoặc ván đã kết thúc chưa | Ngắt mạng một lượt trên hai trình duyệt. Kiểm tra trạng thái, thông báo và quyền chủ phòng |
| Tôi gõ đúng từ khi người khác còn đang đoán | Nếu đáp án lọt vào chat, người còn lại mất cơ hội tự đoán | Dùng một tài khoản người vẽ và hai người đoán. So sánh nội dung mỗi người nhận |

## 2. Người dùng và vai trò

| Vai trò | Nhu cầu | Quyền dự kiến |
|---|---|---|
| Khách | Vào nhanh với nickname | Xem lobby và nhập mã |
| Chủ phòng | Chuẩn bị phòng và điều phối ván | Chọn trò, bắt đầu ván và quản lý phòng |
| Người chơi | Vào đúng phòng và hiểu trạng thái ván | Chơi hoặc đoán theo lượt |
| Người vẽ | Nhận từ bí mật và vẽ cho nhóm | Nhận đáp án và gửi nét vẽ trong lượt của mình |

Ở M1, màn hình quản lý phòng chạy cục bộ để nhóm thử CRUD. Quyền chủ phòng, nickname và luồng tham gia được triển khai cùng lobby ở mốc sau. “Riêng tư” ở M1 là cấu hình để lưu trong dữ liệu phòng.

## 3. User stories & tiêu chí nghiệm thu

### US-01 (Must, M1) – Quản lý cấu hình phòng

**As a** người chuẩn bị buổi chơi, **I want** tạo, xem, sửa và xóa phòng, **so that** tôi có thể chuẩn bị đúng trò và chế độ hiển thị cho nhóm.

- **Given** trang quản lý phòng đang mở, **when** tôi lưu tên phòng hợp lệ, trò Caro hoặc vẽ đoán chữ và chế độ hiển thị, **then** API trả 201 và phòng xuất hiện trong danh sách ngay cả sau khi tải lại.
- **Given** phòng tồn tại, **when** tôi xem chi tiết rồi đổi tên, trò hoặc chế độ, **then** GET theo ID trả 200 và dữ liệu đã sửa xuất hiện trong danh sách sau tải lại.
- **Given** tôi gửi tên rỗng sau khi cắt khoảng trắng, tên dài hơn 80 ký tự hoặc giá trị trò/chế độ ngoài danh sách, **when** POST hoặc PUT được gọi, **then** API trả 400 với một đối tượng có khóa error và dữ liệu cũ được giữ nguyên.
- **Given** phòng đang xuất hiện trong danh sách, **when** tôi xác nhận xóa, **then** DELETE trả 204, phòng biến mất và GET cùng ID trả 404.
- **Given** ID không tồn tại, **when** client gọi GET, PUT với dữ liệu hợp lệ hoặc DELETE cho ID đó, **then** API trả 404 với một đối tượng có khóa error.

### US-02 (Must) – Vào lobby và tham gia phòng

**As a** người chơi, **I want** dùng nickname và mã phòng, **so that** tôi tìm đúng nhóm từ một địa chỉ chung.

- **Given** phòng đang chờ và chưa đầy, **when** tôi nhập nickname hợp lệ và mã đúng, **then** tôi được đưa vào đúng phòng và tên tôi xuất hiện trong danh sách của cả nhóm.
- **Given** mã đã hết hiệu lực hoặc phòng đã đầy, **when** tôi yêu cầu tham gia, **then** tôi thấy lý do tương ứng và danh sách thành viên giữ nguyên.

### US-03 (Must) – Chơi Caro

**As a** người chơi Caro, **I want** bàn 15×15 đồng bộ và kiểm tra lượt trên máy chủ, **so that** hai người luôn nhìn thấy cùng ván.

- **Given** đến lượt X và ô còn trống, **when** X đi một nước hợp lệ, **then** cả hai bên nhận quân X ở cùng tọa độ và lượt chuyển sang O.
- **Given** một bên vừa tạo năm quân liên tiếp theo hàng, cột hoặc đường chéo, **when** máy chủ nhận nước đi, **then** cả hai bên thấy đúng người thắng và nước đi tiếp theo bị từ chối.

### US-04 (Must) – Chơi vẽ đoán chữ

**As a** người đoán, **I want** nhìn thấy nét vẽ theo thời gian thực và gửi câu đoán, **so that** tôi chơi được mà đáp án không bị lộ.

- **Given** vòng có 3–8 người, **when** máy chủ bắt đầu lượt, **then** đúng một người nhận từ khóa. Các máy còn lại nhận nét vẽ và thời gian vòng.
- **Given** một người đoán trả lời đúng, **when** máy chủ đối chiếu đáp án bỏ qua hoa/thường và dấu tiếng Việt, **then** điểm tăng cho người đoán và người vẽ, còn thông điệp chứa đáp án đúng không xuất hiện trong chat của người khác.
- **Given** thời gian vòng hết, **when** máy chủ kết thúc vòng, **then** đáp án xuất hiện với mọi người và lượt vẽ được chuyển hoặc bảng điểm cuối ván được hiển thị.

### US-05 (Must) – Xem kết quả và xử lý người rời phòng

**As a** người còn trong phòng, **I want** biết ván đã kết thúc và ai đang điều phối, **so that** nhóm có thể bắt đầu lượt khác.

- **Given** chủ phòng mất kết nối và còn người trong phòng, **when** máy chủ xác nhận người đó đã rời, **then** cả phòng thấy thông báo và người còn lại được chỉ định làm chủ phòng.
- **Given** ván đã kết thúc và vẫn đủ người, **when** chủ phòng chọn chơi lại, **then** cả mục kết quả và trạng thái bàn được đặt lại cho ván mới.

### US-06 (Must) – Trao đổi trong phòng

**As a** người trong phòng, **I want** nhắn tin cho nhóm, **so that** tôi phối hợp được trước và giữa các ván.

- **Given** hai người đang ở cùng phòng, **when** một người gửi tin nhắn hợp lệ, **then** cả hai thấy cùng nội dung và nickname người gửi.
- **Given** một người thuộc phòng A, **when** họ gửi tin nhắn tới phòng B hoặc gửi nội dung chỉ có khoảng trắng, **then** máy chủ từ chối và danh sách tin nhắn của phòng B giữ nguyên.

| Mức | Tính năng |
|---|---|
| Should | Hồ sơ người chơi và thống kê cơ bản sau MVP |
| Could | Âm thanh hoặc hiệu ứng báo lượt |
| Won't | Xem danh sách ngoài phạm vi bên dưới |

## 4. Mô hình dữ liệu

| Entity | Trường chính | Ghi chú |
|---|---|---|
| Room | id, name, game, visibility, createdAt, updatedAt | SQLite ở M1. Caro và vẽ đoán chữ là hai giá trị game cho phép |
| Người chơi và ván kết thúc | Nickname, danh sách người chơi, điểm, kết quả, thời điểm | Bổ sung khi triển khai gameplay |
| Phiên chơi đang chạy | Mã phòng, chủ phòng, người đang kết nối, lượt, bàn hoặc nét vẽ | Máy chủ giữ trong RAM ở mốc real-time |

## 5. Màn hình và luồng

M1: danh sách phòng → tạo, xem, sửa hoặc xóa → danh sách cập nhật.

MVP: nhập nickname → lobby → tạo phòng hoặc vào bằng mã → chọn trò ở phòng chờ → chơi → xem kết quả.

## 6. Yêu cầu kiểm thử

- Màn hình M1 dùng được ở chiều rộng 375 px, không phải cuộn ngang để tạo hoặc sửa phòng.
- M1 chỉ lắng nghe loopback theo mặc định. SQLite giữ dữ liệu qua tải lại trình duyệt và khởi động lại máy chủ.
- Khi có gameplay, máy chủ kiểm tra phòng, vai trò và lượt trước khi nhận hành động. Từ khóa bí mật chỉ được gửi đến người vẽ.

## 7. Out of scope

- M1: lobby real-time, chat, mã tham gia, xử lý kết nối, triển khai public và cả hai engine trò chơi. Các phần này thuộc mốc phát triển gameplay.
- MVP: thêm trò thứ ba, bot Caro, chế độ khán giả, bảng xếp hạng toàn hệ thống, tài khoản bằng mật khẩu và ứng dụng native.

## 8. Ràng buộc

M1 dùng một repo npm workspaces, React/Vite/TypeScript, Express/TypeScript, Prisma/SQLite và Zod. Đề xuất dự án ưu tiên hai trò đầu tiên trong ba tuần. Việc đưa trạng thái real-time vào Socket.IO và chuyển SQLite sang PostgreSQL được thực hiện ở mốc sau theo lịch môn học.

## 9. Câu hỏi mở để nhóm chốt

- Khi chủ phòng mất kết nối trong lúc chơi, số giây chờ và điều kiện kết thúc ván là gì?
- Nên xử thua hay bỏ lượt khi hết giờ ở Caro? Nhóm dùng giới hạn bao nhiêu giây?
- Khi phòng đang có hơn hai người và đổi sang Caro, hai người chơi được chọn thế nào?
- Nhóm dùng bộ từ tiếng Việt nào và tính điểm theo tốc độ ra sao?
- Sau khi thử với một nhóm, điểm gián đoạn nào xuất hiện thường xuyên nhất?
