# Part A – So sánh 2 phương án giao diện màn hình chính (Sảnh chơi – Lobby)

## 1. Design Prompt sử dụng trên App Generator

> Design the **"Sảnh chơi (Lobby)"** screen for **Multigame**, a real-time multiplayer game room web app for Vietnamese university students (Caro 15×15 and Pictionary).
> Users need to: enter a nickname, join a room quickly with a 6-character code, create a new waiting room, and browse/filter public waiting rooms.
> Data shown: room name, game type (`Caro` or `Vẽ đoán chữ`), 6-character room code, current players / capacity (`1/2`, `4/8`), host nickname, and status (`Đang chờ` / `Đã đầy`).
> Sample data (Vietnamese):
> - `"Hội bạn K19 đánh Caro tối thứ Sáu"` – Caro – Mã `K7M4P2` – `1/2 người` – Chủ phòng: `Khánh Hòa`
> - `"Vẽ đoán chữ lớp CNTT – bộ 120 từ tiếng Việt"` – Vẽ đoán chữ – Mã `R9T2W6` – `4/8 người` – Chủ phòng: `Minh Anh`
> - `"Bàn Caro Giao Lưu Nhanh 30 giây"` – Caro – Mã `N3H8Q5` – `2/2 người` (Đã đầy) – Chủ phòng: `Bảo Ngọc`
> - `"Phòng Vẽ Cuối Tuần – Thử tên phòng dài để kiểm tra không bị tràn chữ trên màn 375px"` – Vẽ đoán chữ – Mã `V6B4D9` – `3/8 người` – Chủ phòng: `Tuấn Kiệt`
> Style: clean, friendly, mobile-first, lots of white space, one primary accent colour (`#0f766e` teal) and subtle amber highlight.
> Use React + TypeScript. Components only, no backend, mock data in a separate file.

---

## 2. Hai phương án bố cục khác nhau

| Phương án | Bố cục | Ảnh desktop | Ảnh mobile (375px) |
|---|---|---|---|
| **Option A – Danh sách gọn (Compact List)** | Một phòng trên mỗi hàng bảng/danh sách, thanh nhập mã và nút Tạo phòng nằm trên cùng | [option-a.png](option-a.png) | [option-a-mobile.png](option-a-mobile.png) |
| **Option B – Lưới thẻ (Responsive Card Grid)** | Lưới thẻ phòng (`grid`), mỗi thẻ nổi bật badge loại trò chơi, mã phòng, thanh trạng thái sức chứa (`1/2`, `4/8`), nút Tham gia ngay trên thẻ, kết hợp bộ lọc `Tất cả / Caro / Vẽ đoán chữ` | [option-b.png](option-b.png) | [option-b-mobile.png](option-b-mobile.png) |

---

## 3. Bảng chấm điểm bỏ phiếu theo tiêu chí PRD (thang 1–3)

| Tiêu chí (dựa trên PRD US-02 & yêu cầu mobile 375px) | Option A (List) | Option B (Card Grid) |
|---|---:|---:|
| Người dùng chính hoàn thành luồng chính (nhập nickname → vào phòng) với ít thao tác nhất | 2 | **3** |
| Thông tin quan trọng nhất (loại trò, mã phòng, số người còn trống) nhìn thấy ngay | 2 | **3** |
| Dùng tốt trên điện thoại 375 px (không tràn chữ, không cuộn ngang) | 2 | **3** |
| Dễ ghép vào code hiện có (ít thư viện mới, giữ nguyên locator E2E) | **3** | **3** |
| **Tổng điểm** | **9 / 12** | **12 / 12** |

---

## 4. Quyết định lựa chọn

**Chọn Option B (Responsive Card Grid) kết hợp thanh nhập mã nhanh và bộ lọc trò chơi của Option A.**

**Lý do (1 câu):** Thẻ phòng giúp sinh viên nhận diện ngay trò chơi (Caro hay Vẽ đoán chữ), mã phòng 6 ký tự và số chỗ trống chỉ trong 1 ánh nhìn trên cả desktop lẫn màn 375 px mà vẫn giữ tối thiểu thao tác vào phòng (US-02).
