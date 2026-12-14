# Nguồn asset UI

- Ảnh chuẩn lobby `reference/approved-game-launcher.png`: người dùng cung cấp/chọn trong cuộc trò chuyện, được giữ nguyên để đối chiếu.
- Sáu PNG trong `apps/client/public/artwork` (`chess`, `caro`, `pictionary`, mỗi game Dark/Light): tạo riêng cho dự án bằng công cụ image generation trong phiên làm việc. Prompt yêu cầu artwork không chữ và không UI: cặp quân mã đen/ngà, X/O kính coral, bút máy/vương miện/sổ vẽ; phiên bản Dark indigo và Light pearl-pink.
- Hai ảnh card Cờ Tướng ngoài trang chủ do người dùng cung cấp: `ada9cc27-e626-4e1b-b40b-4ca662ac2f11.jpg` dùng cho giao diện sáng, `d29bbbb9-6642-4b1e-b253-df0ca19ec88c.jpg` dùng cho giao diện tối. Bản WebP 1280×800 tại `apps/client/public/artwork/xiangqi-light.webp` và `xiangqi-dark.webp` giữ nguyên bố cục ảnh; CSS ưu tiên phần bàn cờ bên phải khi card hẹp.
- Logo M, sóng nền SVG và sáu loại quân cờ SVG: vector viết trực tiếp trong dự án. Quân cờ không dùng ảnh chụp giao diện hoặc font emoji.
- Icon thao tác: `lucide-react`, license trong package tương ứng.
- Chín icon rank Cờ Tướng (`01-tan-thu` đến `09-ky-vuong`): người dùng cung cấp trong thư mục `icon-only`, PNG RGBA 1024×1024. Bản WebP 512×512 tại `apps/client/public/artwork/xiangqi/ranks/` giữ nền trong suốt và hình gốc; không vẽ lại hoặc dùng ảnh huy hiệu có bảng tên trong thư mục khác. Biểu tượng phân hạng vẫn là SVG viết trong dự án.
- Font Cờ Tướng: Noto Sans variable (Latin, Latin mở rộng, tiếng Việt) và tập con Noto Sans SC 600 cho chữ quân, nguồn Google Fonts `ofl/notosans`/`ofl/notosanssc`. Asset WOFF2 đóng gói local tại `apps/client/public/artwork/xiangqi/fonts/`, kèm hai giấy phép SIL Open Font License và README nguồn; không gọi dịch vụ font ngoài khi chơi.
- Hiệu ứng chém/tách đôi quân, vòng xung kích, tia lửa và chiếu hết được viết bằng CSS/SVG trong dự án, dùng màu Design Tokens; không thêm ảnh/video dịch vụ ngoài.
- Ảnh thư mục `qa`: chụp từ ứng dụng thật bằng Playwright; dữ liệu kiểm thử riêng. Không dùng ảnh QA thay cho UI tương tác.
