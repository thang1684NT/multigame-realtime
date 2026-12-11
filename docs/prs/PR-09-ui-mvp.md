# PR #9 – Tích hợp UI Sảnh chơi (Option B) & Mini Design System (`feat/ui-lobby` → `main`)

## What
Tích hợp giao diện **Sảnh chơi (Lobby)** mới theo **Option B (Responsive Card Grid)** kết hợp **bộ lọc trò chơi của Option A** tại `client/src/components/generated/LobbyRoomCardGrid.tsx`, nối trực tiếp vào dữ liệu Socket.IO thật (`lobby:rooms`) và chuẩn hóa toàn bộ màu sắc/typography/spacing qua `client/src/styles/tokens.css`.

## Why this option
Thẻ phòng cho thấy ngay loại trò chơi (`Caro` / `Vẽ đoán chữ`), mã 6 ký tự và thanh sức chứa (`1/2`, `4/8`) chỉ trong một ánh nhìn trên cả desktop và điện thoại `375px`, giảm tối đa số lần chạm để vào phòng (PRD `US-02`, đạt `12/12` điểm bỏ phiếu so với `9/12` của Option A).

## Screenshots
- So sánh 2 phương án & bảng điểm: [docs/ui/ui-comparison.md](../ui/ui-comparison.md)
- Option A: [option-a.png](../ui/option-a.png) · [option-a-mobile.png](../ui/option-a-mobile.png)
- Option B (chọn): [option-b.png](../ui/option-b.png) · [option-b-mobile.png](../ui/option-b-mobile.png)
- Bản tích hợp cuối: [final-desktop.png](../ui/final-desktop.png) · [final-375px.png](../ui/final-375px.png)

## Accessibility Audit & Top 5 Fixes
1. **Skip-to-content link & `aria-current="page"` (`client/src/room-page.tsx`):** Thêm liên kết bỏ qua đầu trang và đánh dấu tab đang hoạt động cho người dùng bàn phím/trình đọc màn hình.
2. **Độ tương phản chữ phụ & badge (`client/src/styles/tokens.css`):** Chuyển màu chữ phụ sang `--color-gray-500: #4b5563` (tương phản `7.56:1` trên trắng) và nhãn nhấn sang `--color-accent-text: #78350f` trên `#fef3c7` (`8.3:1`), đảm bảo vượt ngưỡng WCAG AA `≥ 4.5:1`.
3. **Nút chạm tối thiểu 44px & nhãn nút rõ ngữ cảnh (`LobbyRoomCardGrid.tsx`, `styles.css`):** Đặt `min-height: 44px` cho nút/ô nhập và gắn `aria-label="Tham gia phòng <tên>"` cho từng thẻ để trình đọc màn hình phân biệt được các nút "Tham gia".
4. **Trạng thái `loading / error / empty` rõ vai trò ARIA (`LobbyRoomCardGrid.tsx`):** Gắn `role="status"` khi đang kết nối, `role="alert"` khi mất kết nối, `aria-pressed` cho các nút lọc và `role="progressbar"` cho thanh sức chứa phòng.
5. **Viền focus bàn phím nhất quán (`styles.css`):** Duy trì `:focus-visible { outline: 3px solid var(--color-focus); outline-offset: 2px; }` trên mọi nút, thẻ lọc và ô nhập liệu.

## Responsive + Accessibility Checklist
- [x] Dùng được ở chiều rộng `375 px` (iPhone SE), `0 px` thanh cuộn ngang (kiểm chứng tự động trong `e2e/responsive-a11y.spec.ts`)
- [x] Hoàn thành luồng chính chỉ bằng bàn phím (`Tab`, `Enter`), viền focus rõ ràng
- [x] Mọi `<input>` và `<select>` đều có `<label>` gắn kết; mọi `<button>` đều có tên truy cập được
- [x] Độ tương phản màu chữ/nền theo Design Tokens đạt WCAG AA (`≥ 4.5:1`, mục tiêu Lighthouse Accessibility ≥ 90)
- [x] Không có `<img>` thiếu thuộc tính `alt`
- [x] Toàn bộ unit/API tests (`25/25`) và Playwright E2E (`main-flow.spec.ts` + `responsive-a11y.spec.ts`) đều xanh, không phải sửa locator cũ

## Not changed
**No files in `server/` changed.** Toàn bộ API, Socket.IO và cơ sở dữ liệu được giữ nguyên 100%.
