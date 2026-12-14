# US-03 – Chơi Caro 15×15 (Bằng chứng Test-First / TDD & Săn Test Yếu)

## 1. Pha ĐỎ (Red Phase – Viết test trước khi có code tính năng)

File `server/tests/us03-caro.test.ts` được viết trước dựa trực tiếp trên hai tiêu chí nghiệm thu của `US-03` trong `docs/PRD.md`:
- **AC1:** Kiểm tra đặt quân `X` hợp lệ vào ô trống trên bàn `15×15`, phát tọa độ đồng bộ cho cả hai người chơi, chuyển lượt sang `O`; từ chối đánh sai lượt, ô đã có quân hoặc tọa độ ngoài `0..14`.
- **AC2:** Kiểm tra thắng 5 quân liên tiếp trên **hai bộ tọa độ khác nhau** (hàng ngang cho `X` và đường chéo phụ cho `O` để chống hard-code) và từ chối mọi nước đi tiếp theo sau khi có người thắng.

### Kết quả chạy `npm test` khi chưa viết code `US-03` (Verbatim Red Output)

```text
 RUN  v3.2.7 .../server

 ❯ tests/us03-caro.test.ts (4 tests | 4 failed) 2511ms
   × US-03 Caro 15x15 Server-Authoritative Gameplay (TDD) > US-03 AC1: places X on an empty cell, broadcasts same coordinates to both players, and switches turn to O 649ms
     → Server did not acknowledge event "game:start" within 600ms
   × US-03 Caro 15x15 Server-Authoritative Gameplay (TDD) > US-03 AC1 (Server authority): rejects wrong-turn moves, occupied cells, and out-of-bounds coordinates 625ms
     → Server did not acknowledge event "game:start" within 600ms
   × US-03 Caro 15x15 Server-Authoritative Gameplay (TDD) > US-03 AC2 (Horizontal 5-in-a-row): declares winner for both players and rejects subsequent moves 622ms
     → Server did not acknowledge event "game:start" within 600ms
   × US-03 Caro 15x15 Server-Authoritative Gameplay (TDD) > US-03 AC2 (Diagonal 5-in-a-row by O): detects anti-diagonal victory with a distinct coordinate set 614ms
     → Server did not acknowledge event "game:start" within 600ms
 ✓ tests/us02-lobby.test.ts (2 tests) 57ms
 ✓ tests/us06-chat.test.ts (2 tests) 77ms
 ✓ tests/rooms.test.ts (4 tests) 211ms
 ✓ tests/unit/lobby-store.unit.test.ts (3 tests) 8ms

 Test Files  1 failed | 4 passed (5)
      Tests  4 failed | 11 passed (15)
```

---

## 2. Lỗi thật được bộ test TDD bắt ngay trong lúc triển khai

Ở lần chạy đầu sau khi cài đặt `caroEngine` và gắn sự kiện vào `server/src/sockets/lobby-handlers.ts`:
- 3/4 test của `us03-caro.test.ts` xanh, nhưng **test AC1 đầu tiên báo đỏ** tại dòng 128 (`expected null to be 'X'` trên gói `game:state` mà người chơi `O` nhận).
- **Nguyên nhân:** Handler `game:start` vừa phát `room:updated` (đã chứa `caroState` khởi tạo) vừa phát trùng thêm một gói `game:state` rỗng, khiến listener `once(playerO, 'game:state')` bắt phải gói khởi tạo đến trễ thay vì gói cập nhật nước đi `(7, 8)`.
- **Cách xử lý đúng luật TDD:** Giữ nguyên 100% file `server/tests/us03-caro.test.ts` (không sửa test), bỏ lệnh `emit('game:state')` thừa trong `game:start` tại `server/src/sockets/lobby-handlers.ts` để `game:state` chỉ phát khi có nước đi mới.

---

## 3. Pha XANH (Green Phase) & Kiểm tra chống gian lận

- Toàn bộ **4/4 test trong `us03-caro.test.ts` chuyển sang XANH** (`97ms`), nâng tổng bộ Vitest lên **19/19 test đạt** (`17` trên `server` + `2` trên `client`).
- Đối chiếu chống gian lận:
  - File `server/tests/us03-caro.test.ts` không bị chỉnh sửa dòng nào sau pha Đỏ.
  - Không có điều kiện `NODE_ENV === 'test'`, không có `.skip` và không có tọa độ test nào xuất hiện trong `server/src/games/caro.ts`.
- **Kiểm tra chéo (Mutation check):** Khi đổi tạm `CARO_WIN_LENGTH = 5` thành `6` trong `caro.ts`, cả hai test AC2 (ngang và chéo) lập tức chuyển sang ĐỎ; khôi phục `5` thì toàn bộ xanh trở lại.

---

## 4. Báo cáo "Săn Test Yếu" (Weak-Test Hunt – Part C)

- **Test yếu tìm thấy:** Trong `server/tests/us02-lobby.test.ts` (nhánh kiểm tra nhập mã phòng lạ `'ZZZZZZ'`), bài test ban đầu chỉ viết:
  ```ts
  expect(unknownAttempt.ok).toBe(false)
  ```
- **Vì sao yếu:** Bất kỳ lỗi nào (kể cả lỗi cú pháp payload, lỗi nickname hay lỗi hệ thống ngoài ý muốn) cũng trả `ok: false` và làm test xanh giả, đồng thời không kiểm tra xem RAM store có vô tình tạo phòng rác `'ZZZZZZ'` hay không.
- **Cách sửa:** Siết chặt thành kiểm tra toàn bộ đối tượng phản hồi và trạng thái store:
  ```ts
  expect(unknownAttempt).toEqual({
    ok: false,
    error: 'Mã phòng không tồn tại hoặc đã hết hiệu lực.',
  })
  expect(store.getRoom('ZZZZZZ')).toBeUndefined()
  ```
