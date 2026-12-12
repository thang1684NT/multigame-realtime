# Cờ Tướng – nâng cấp trận đấu, 12/12/2026

[Mở gallery ảnh](gallery.html) · [Bố cục và tương tác](results.json) · [Chiếu hết](finish-results.json) · [Reconnect và bàn phím](reconnect-results.json)

- Popup thắng/thua/hòa chứa lý do kết thúc, Elo khi Ranked và sẵn sàng/chơi lại. Có đóng/mở lại, xem bàn và hủy sẵn sàng.
- Hai thẻ desktop rộng 176–200px, cách bàn 8px; mở rộng/thu gọn bằng nút hoặc Escape. Bàn Hoàng Mộc duy nhất.
- Font Noto Sans tiếng Việt và tập con Noto Sans SC cho chữ quân, đóng gói local kèm OFL.
- Máy chủ bốc đỏ/đen mỗi ván bằng `crypto.randomInt(2)`, kể cả rematch; hai ván có thể cùng màu.
- Ăn quân chém tách đôi, vòng xung kích/tia lửa; chiếu hết có hiệu ứng kết liễu. Quân úp vẫn trống trong hiệu ứng. Reduced motion tắt chuyển động.

| Kiểm chứng | Kết quả |
|---|---|
| Bố cục | 40/40: OPEN/HIDDEN × sáng/tối × thường/mở rộng × năm viewport |
| Viewport | 1366×768, 1366×900, 1920×1080, 768×1024, 375×812; không tràn ngang |
| Trận PvP thật | Capture/privacy/khán giả/reload, hòa, popup, hủy sẵn sàng, tự rematch và đầu hàng đạt |
| Chiếu hết | Đạt: hai phía host, engine/socket thật với thế dựng mate một nước `e7e8`; delay popup, reduced motion, focus, reload |
| Reconnect và bàn phím | OPEN/HIDDEN: bỏ lỡ đúng một capture khi ngắt socket, nối lại không phát hiệu ứng cũ, capture tiếp theo vẫn chạy; Tab/Shift+Tab giữ focus popup |
| E2E Xiangqi | 4/4: HIDDEN privacy/replay, OPEN AI, HIDDEN AI, Ranked fallback/Elo/reload/tìm trận mới |
| Server liên quan | 22/22: rules/privacy, lifecycle, Ranked và bốc màu |
| Client effects | 4/4: mặt úp, quân ngửa/hướng bàn, snapshot lặp/catch-up, kết liễu |
| Lint/build | Đạt ESLint và production build client/server |

Các ảnh hiệu ứng được dừng ở 220ms (ăn quân) hoặc 500ms (chiếu hết) để xem rõ, sử dụng CSS animations thật. Đếm 15 animation khi ăn quân và 24 khi chiếu hết; overlay không chặn input. Popup tự mở sau hiệu ứng chiếu hết 1,5 giây, 200ms với reduced motion.

Đo tại 1366×768: bàn rộng khoảng 479px thường và 533px mở rộng, thẻ mỗi bên 176px, khoảng cách 8px. Các ván PvP thực tế trong `results.json` có thể bốc cùng màu trước/sau rematch; unit test kiểm chứng xác định cả hai kết quả màu và bốc lại, không ép đổi màu theo lượt.

Script QA local: `.cache/qa/xiangqi-match-upgrade-review.mjs`, `.cache/qa/xiangqi-finish-review.mjs`, `.cache/qa/xiangqi-reconnect-effect-review.mjs`; máy chủ thế chiếu hết riêng là `.cache/qa/xiangqi-finish-server.ts`. App chính tại `127.0.0.1:5179/3009`; máy chủ chiếu hết dùng `5182/3012` và SQLite `xiangqi-finish.db`, không thêm endpoint fixture vào app. Chạy shell với `scripts/local-env.ps1`, `LOCAL_TEST_DATABASE=1`, browser/cache/artifact trên D. Không dùng cloud.

Full E2E mọi game chưa chạy lại; hai ca Chess chưa đạt trong báo cáo lịch sử vẫn được ghi tại `docs/IMPLEMENTATION_STATUS.md`. Migration PostgreSQL chưa triển khai/kiểm thử, bot strength chưa calibration. Chưa commit/push/merge/deploy.
