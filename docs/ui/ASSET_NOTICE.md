# Nguồn asset UI

- Ảnh chuẩn lobby `reference/approved-game-launcher.png`: người dùng cung cấp/chọn trong cuộc trò chuyện, được giữ nguyên để đối chiếu.
- Sáu PNG trong `apps/client/public/artwork` (`chess`, `caro`, `pictionary`, mỗi game Dark/Light): tạo riêng cho dự án bằng công cụ image generation trong phiên làm việc. Prompt yêu cầu artwork không chữ và không UI: cặp quân mã đen/ngà, X/O kính coral, bút máy/vương miện/sổ vẽ; phiên bản Dark indigo và Light pearl-pink.
- Logo M, sóng nền SVG và sáu loại quân cờ SVG: vector viết trực tiếp trong dự án. Quân cờ không dùng ảnh chụp giao diện hoặc font emoji.
- Icon thao tác: `lucide-react`, license trong package tương ứng.
- Ảnh thư mục `qa`: chụp từ ứng dụng thật bằng Playwright; dữ liệu kiểm thử riêng. Không dùng ảnh QA thay cho UI tương tác.
