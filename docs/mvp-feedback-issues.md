# Danh sách GitHub Issues từ Góp ý MVP Checkpoint (`label: mvp-feedback`)

Các góp ý nhận được sau buổi Demo MVP được chuyển thành issue hành động được (nêu rõ nguồn, hiện tượng, kỳ vọng, mức độ ưu tiên và story liên quan).

---

## Issue 1 (`must-fix`) – Thông báo rõ trong phòng khi chủ phòng rời đi hoặc mất kết nối
- **Labels:** `mvp-feedback`, `must-fix`
- **Source:** Nhóm bạn & Giảng viên – MVP Checkpoint
- **What happened:** Khi chủ phòng đóng tab giữa chừng, quyền chủ phòng đã tự động chuyển sang người tiếp theo nhưng các thành viên còn lại không thấy thông báo hệ thống giải thích ai vừa trở thành chủ phòng mới.
- **Expected:** Khi chủ phòng thoát, máy chủ phát thông báo hệ thống trong khung chat và banner đầu phòng (*"Khánh Hòa đã rời phòng. Minh Anh là chủ phòng mới."*).
- **Related story:** `US-05`

## Issue 2 (`must-fix`) – Hiển thị toast xác nhận và phản hồi loading khi bấm nút Tham gia phòng
- **Labels:** `mvp-feedback`, `must-fix`
- **Source:** Nhóm đánh giá chéo – MVP Checkpoint
- **What happened:** Khi mạng hơi chậm lúc bấm **Tham gia** trên thẻ phòng công khai, nút chỉ mờ đi nhẹ mà chưa đổi chữ sang *"Đang vào phòng…"* khiến người chơi dễ bấm đúp.
- **Expected:** Nút hiển thị trạng thái *"Đang vào phòng…"* trong khi chờ ack từ máy chủ và tự mở phòng chờ ngay khi thành công.
- **Related story:** `US-02`

## Issue 3 (`nice-to-have`) – Thêm tùy chọn mở nhanh phòng chờ từ cấu hình phòng đã lưu ở M1
- **Labels:** `mvp-feedback`, `nice-to-have`
- **Source:** Góp ý trải nghiệm người dùng – MVP Checkpoint
- **What happened:** Hiện người dùng quản lý cấu hình phòng ở tab **Cấu hình phòng (M1)** và mở phòng chơi ở tab **Sảnh chơi** tách biệt nhau.
- **Expected:** Mỗi dòng phòng cấu hình ở tab M1 có thêm nút **"Mở sảnh từ mẫu này"** để điền sẵn tên phòng, trò chơi và chế độ vào form tạo phòng chờ.
- **Related story:** `US-01`, `US-02`

## Issue 4 (`nice-to-have`) – Tự động đếm ngược và kết thúc vòng Pictionary trên máy chủ khi hết 80 giây
- **Labels:** `mvp-feedback`, `nice-to-have`
- **Source:** Giảng viên – MVP Checkpoint
- **What happened:** Hiện giao diện có đồng hồ đếm ngược 80 giây nhưng việc chuyển vòng vẫn cần chủ phòng/người vẽ bấm **Kết thúc vòng** khi hết giờ.
- **Expected:** Máy chủ gắn timer `setTimeout` cho từng vòng Pictionary để tự động lộ đáp án và chuyển lượt vẽ ngay khi hết 80 giây.
- **Related story:** `US-04`

---

## Lệnh GitHub CLI (`gh`) để tạo nhanh trên repo GitHub của nhóm

```bash
gh label create mvp-feedback --color FBCA04 --description "Feedback from MVP checkpoint"
gh label create must-fix --color D93F0B --description "Must fix before next milestone"
gh label create nice-to-have --color 0E8A16 --description "Improvement if time permits"

gh issue create --label "mvp-feedback,must-fix" \
  --title "Show clear room notification when host disconnects and transfers ownership" \
  --body "Source: MVP Checkpoint feedback\nWhat happened: Host transfers automatically on disconnect, but remaining players do not see an explicit announcement.\nExpected: Broadcast a system notice naming the new host.\nSeverity: must-fix\nRelated story: US-05"

gh issue create --label "mvp-feedback,must-fix" \
  --title "Show explicit loading text on Join Room card button to prevent double clicks" \
  --body "Source: Peer team, MVP Checkpoint\nWhat happened: Clicking Join on a room card disables the button without changing text.\nExpected: Show 'Đang vào phòng…' while waiting for socket acknowledgement.\nSeverity: must-fix\nRelated story: US-02"

gh issue create --label "mvp-feedback,nice-to-have" \
  --title "Allow launching a live lobby room directly from a saved M1 room preset" \
  --body "Source: MVP Checkpoint feedback\nWhat happened: M1 room configuration tab and live Lobby tab are separate.\nExpected: Add a quick button to pre-fill Lobby creation form from a saved preset.\nSeverity: nice-to-have\nRelated story: US-01, US-02"
```
