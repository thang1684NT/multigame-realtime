# Quân Cờ Tướng · 12/12/2026

Mặt ngửa sáng, viền kép, bóng nhẹ; chữ Hán co theo mặt quân. Mặt úp trống hoàn toàn, viền đỏ/đen phân biệt hai bên. Dùng chung kiểu quân cho bàn/replay/quân đã ăn/kỳ phổ/hình chọn biến thể.

QA PASS 32/32: OPEN/HIDDEN × Hoàng Mộc/Thanh Ngọc × tối/sáng × 1366×768, 1920×1080, 768×1024, 375×812. Kết quả đo tỉ lệ/căn giữa glyph, overflow và tương tác ở [results.json](results.json). Không lỗi JavaScript; lint và client build đạt. Script local: `.cache/qa/xiangqi-piece-review.mjs`.

Đã kiểm tra chọn quân bằng bàn phím, nước hợp lệ/last move/kỳ phổ, lật quân sau nước đi, capture riêng tư với hai người chơi và một khán giả, reload/reconnect và hòa. Đổi skin bằng control thật ở 1366×768; nền Thanh Ngọc giữ gradient sáng và sidebar giãn khi mở tùy chỉnh.

| Mẫu | Desktop tối | Mobile sáng |
|---|---|---|
| Cờ ngửa · Hoàng Mộc | [Bàn](open-wood-dark-1366.png) · [Phòng](open-wood-dark-1366-room.png) | [Bàn](open-wood-light-375.png) · [Phòng](open-wood-light-375-room.png) |
| Cờ úp · Hoàng Mộc | [Bàn](hidden-wood-dark-1366.png) · [Phòng](hidden-wood-dark-1366-room.png) | [Bàn](hidden-wood-light-375.png) · [Phòng](hidden-wood-light-375-room.png) |
| Cờ ngửa · Thanh Ngọc | [Bàn](open-jade-dark-1366.png) · [Phòng](open-jade-dark-1366-room.png) | [Bàn](open-jade-light-375.png) · [Phòng](open-jade-light-375-room.png) |
| Cờ úp · Thanh Ngọc | [Bàn](hidden-jade-dark-1366.png) · [Phòng](hidden-jade-dark-1366-room.png) | [Bàn](hidden-jade-light-375.png) · [Phòng](hidden-jade-light-375-room.png) |

Full E2E gốc chưa chạy lại sau redesign; các lượt QA này được báo riêng. Không sửa assertion hoặc thêm skip vào test cũ.
