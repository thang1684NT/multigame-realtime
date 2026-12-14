# PR #8 – US-04: Chơi vẽ đoán chữ – Pictionary (`feat/us-04-pictionary` → `main`)

## What
Implements **Feature 4 / US-04 (Chơi vẽ đoán chữ – Pictionary)** theo quy trình Test-First (TDD) kết hợp sử dụng trực tiếp các công cụ tự động hóa vừa xây dựng ở Lab 05. Closes US-04 in `docs/PRD.md`.

## How
- **Bộ từ & Engine (`server/src/data/words.vi.json`, `server/src/games/pictionary.ts`):** 120 từ tiếng Việt thuộc 5 chủ đề; engine độc lập (`onStart`, `onAction`, `getPublicState`, `isFinished`, `getResult`); chuẩn hóa tiếng Việt bỏ dấu/hoa thường (`normalizeVietnamese`); chấm điểm theo tốc độ (`100 / 80 / 60` cho người đoán, `+30` cho người vẽ).
- **Bảo mật từ khóa trên Server (`server/src/rooms/lobby-store.ts`, `server/src/sockets/lobby-handlers.ts`):** Phát `pictionary:state` và `room:updated` riêng từng socket (`emitPictionaryStatePerMember`) để chỉ người vẽ nhận `secretWord`, người đoán nhận `secretWord: null`; ẩn đáp án đúng khỏi chat chung (kể cả khi người chơi vô tình gõ đáp án vào `chat:send`).
- **Giao diện Canvas (`client/src/pictionary-board.tsx`):** `<canvas>` thuần hỗ trợ chọn màu, cỡ nét, tẩy, xóa hết, gom lô điểm nét vẽ mỗi `40ms` trước khi gửi qua socket, ô đoán từ khóa, đồng hồ vòng và bảng điểm trực tiếp.

## Acceptance criteria check
| AC | How I checked | Result |
|---|---|---|
| **AC1:** Vòng 3–8 người, bắt đầu lượt → đúng 1 người nhận từ khóa; các máy còn lại nhận nét vẽ & thời gian vòng | Kiểm chứng tự động trong `server/tests/us04-pictionary.test.ts` (3 socket: drawer nhận `secretWord`, 2 guesser nhận `null` + `roundDurationSec` + nhận ngay lô `draw:stroke`). | **Pass** |
| **AC2:** Người đoán trả lời đúng (bỏ qua hoa/thường & dấu) → cộng điểm cho người đoán & người vẽ, đáp án không hiện trong chat người khác | Gửi đáp án in hoa không dấu (`"PHO BO"`) trong `us04-pictionary.test.ts` → cả 2 bên tăng điểm, mảng `chat:message` của người đoán thứ 2 không chứa từ khóa bí mật. | **Pass** |
| **AC3:** Hết vòng → đáp án xuất hiện với mọi người, chuyển lượt vẽ hoặc hiện bảng điểm cuối ván | Gọi `round:end` qua đủ 3 vòng trong `us04-pictionary.test.ts` → vòng 1 hiện `revealedWord` & chuyển sang `Minh Anh`; vòng cuối trả `finished: true` cùng bảng điểm 3 người. | **Pass** |

## Automations used
- **`pictionary-words` MCP server (Part E):** Chạy `check_word_pack_quality` trên `server/src/data/words.vi.json` xác nhận đủ `120` từ, `0` từ trùng sau khi bỏ dấu và `0` mục rỗng trước khi ghép vào engine.
- **`/test-and-fix`:** Chạy vòng lặp TDD trên `server/tests/us04-pictionary.test.ts` (từ 3 test đỏ ban đầu khi `game:start` chưa hỗ trợ `PICTIONARY` cho tới 3/3 xanh), không chỉnh sửa bất kỳ file nào trong `tests/`.
- **`code-reviewer` subagent:** Rà soát diff trước khi mở PR, phát hiện 1 điểm `HIGH` quan trọng (nguy cơ người chơi gõ đáp án vào kênh `chat:send` thường thay vì `guess:submit` làm lộ từ khóa) → đã thêm lớp chặn trực tiếp trong `LobbyStore.addChatMessage`.
- **Playwright MCP / E2E:** Kiểm chứng lại toàn bộ luồng ứng dụng trên trình duyệt Chromium (`npm run test:e2e`).
