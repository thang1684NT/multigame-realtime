# PR #6 – US-03: Chơi Caro 15×15 theo hướng Test-First (`feat/us-03-caro` → `main`)

## What
Implements **US-03 (Chơi Caro)** theo quy trình **TDD (Red → Green)**. Closes US-03 in `docs/PRD.md`.

## How
- Viết trước bộ kiểm thử nghiệm thu `server/tests/us03-caro.test.ts` (4 kịch bản bao phủ AC1, kiểm tra quyền/lượt trên server, AC2 thắng ngang và thắng chéo phụ, chặn đánh tiếp khi ván kết thúc) và xác nhận trạng thái **Đỏ** trước khi viết code.
- Xây dựng game engine độc lập `server/src/games/caro.ts` (`onStart`, `onAction`, `getPublicState`, `isFinished`, `getResult`) và gắn sự kiện `game:start`, `caro:move`, `game:state` vào `LobbyStore` + `lobby-handlers.ts`.
- Tạo giao diện bàn cờ `client/src/caro-board.tsx` (`15×15`, đánh dấu nước vừa đi, tô sáng đường 5 quân chiến thắng và nút *Chơi lại* cho chủ phòng).
- Bổ sung unit test `server/tests/unit/caro-engine.unit.test.ts` kiểm tra thắng dọc, tính bất biến của state và trường hợp hòa 225 nước.

## Acceptance criteria check
| AC | How I checked | Result |
|----|---------------|--------|
| **AC1:** Đến lượt X và ô trống, X đánh hợp lệ → cả 2 bên nhận quân X ở cùng tọa độ và lượt sang O | Kiểm tra tự động trong `us03-caro.test.ts` + E2E Playwright mở 2 context trình duyệt đánh tại `Ô hàng 8 cột 8` và xác nhận bên kia hiện `Ô hàng 8 cột 8 (X)`. | **Pass** |
| **AC2:** Tạo 5 quân liên tiếp (ngang/dọc/chéo) → cả 2 bên thấy đúng người thắng và nước tiếp theo bị từ chối | Kiểm tra với 3 hướng khác nhau (ngang, dọc, chéo phụ) trong `us03-caro.test.ts` & `caro-engine.unit.test.ts`; gọi tiếp `caro:move` sau khi thắng trả lỗi `"Ván chơi đã kết thúc."`. | **Pass** |

## AI usage & Anti-cheat check
- File `server/tests/us03-caro.test.ts` giữ nguyên không đổi từ pha Đỏ sang pha Xanh.
- Đã bắt được 1 lỗi race condition thực tế nhờ test AC1 (sự kiện `game:start` phát dư một gói `game:state` rỗng) và sửa ngay trong `server/src/sockets/lobby-handlers.ts`.
