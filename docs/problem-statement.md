# Problem Statement – Phòng chơi game đa người real-time

## Team

| Họ tên | MSSV | Vai trò ban đầu |
|---|---|---|
| Dương Khánh Hòa | DE180869 | Tech lead |
|  |  | Tech lead |
|  |  | QA/Test lead |
|  |  | Security & DevOps lead |
|  |  | Reviewer |

## 1. Người dùng

Nhóm 3–8 sinh viên nói tiếng Việt muốn chơi nhanh với bạn bè từ xa. Trong cùng nhóm, hai người có thể chơi một ván Caro, còn 3–8 người có thể chơi vẽ đoán chữ.

## 2. Vấn đề

Giả thuyết cần kiểm chứng với người chơi: khi đổi từ Caro sang vẽ đoán chữ, các nhóm có thể phải gửi lại link, nhắc lại cách vào phòng và chờ người đến sau tìm đúng chỗ. Khi một người mất kết nối, nhóm cần biết ván đang tiếp tục hay đã kết thúc.

## 3. Giải pháp đề xuất

Một web app cho phép vào bằng nickname, tạo hoặc tham gia phòng bằng mã, chat và chọn trò ngay trong phòng. Bản đầu gồm Caro (hai người, bàn 15×15, thắng khi có năm quân liên tiếp) và vẽ đoán chữ (3–8 người, luân phiên người vẽ). Máy chủ kiểm tra lượt và đồng bộ trạng thái, chỉ tiết lộ từ khóa cho người vẽ. Kết thúc ván có kết quả và tùy chọn chơi lại.

## 4. Vì sao chọn đề tài này?

Nhóm có thể hoàn thiện một luồng chơi chung trong ba tuần và dùng hai trò có cơ chế khác nhau để kiểm tra khả năng tái sử dụng phần phòng. Việc demo sẽ tập trung vào đồng bộ, luật chơi và xử lý ngắt kết nối.

## 5. Luồng chính

Nhập nickname → tạo phòng hoặc vào bằng mã → chờ đủ người và chọn trò → chơi theo thời gian thực → xem kết quả và chơi lại.

## 6. Rủi ro và câu hỏi mở

- Kiểm chứng khó khăn khi đổi trò bằng cách quan sát một nhóm bạn chơi thử.
- Thử độ trễ nét vẽ và trạng thái khi chủ phòng hoặc người đang đến lượt mất kết nối.
- Thống nhất cách xử lý hết giờ ở Caro, bộ từ tiếng Việt và cách tính điểm ở vẽ đoán chữ.
