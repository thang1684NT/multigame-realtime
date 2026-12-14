# Ảnh card Cờ Tướng trang chủ

- Giao diện sáng: `ada9cc27-e626-4e1b-b40b-4ca662ac2f11.jpg` → `xiangqi-light.webp` (155.808 byte).
- Giao diện tối: `d29bbbb9-6642-4b1e-b253-df0ca19ec88c.jpg` → `xiangqi-dark.webp` (112.568 byte).
- WebP 1280×800 giữ nguyên bố cục; card ưu tiên phần bàn cờ bên phải khi hẹp. Lớp phủ và chữ đổi theo theme.

[Kết quả browser QA](results.json): **12/12 đạt** (hai theme × 1366×768, 1920×1080, 768×1024, 600×900, 430×932, 375×812). Ảnh tải đúng, đổi theme và nhớ sau reload, Enter mở đúng sảnh, bốn card còn đủ, artwork Chess/Caro/Pictionary giữ đúng nguồn, không cuộn ngang hay lỗi JavaScript. ESLint và client production build đạt.

| | Sáng | Tối |
|---|---|---|
| Desktop | [Card](home-light-1366x768-card.png) · [Trang chủ](home-light-1366x768.png) | [Card](home-dark-1366x768-card.png) · [Trang chủ](home-dark-1366x768.png) |
| Mobile 375px | [Card](home-light-375x812-card.png) · [Trang chủ](home-light-375x812.png) | [Card](home-dark-375x812-card.png) · [Trang chủ](home-dark-375x812.png) |

Ảnh nguồn do người dùng cung cấp; mapping nguồn tại `docs/ui/ASSET_NOTICE.md`. Script local `.cache/qa/prepare-xiangqi-home-art.mjs` và `.cache/qa/xiangqi-home-art-review.mjs`, browser/cache/output trên ổ D. Không cần thêm ảnh cho card này.
