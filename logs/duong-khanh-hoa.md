# AI Engineering Log – Dương Khánh Hòa (DE180869)

> Ghi nhận quá trình điều phối, kiểm chứng và hiệu chỉnh AI agent theo quy trình Plan → Build → Verify.

## 2026-12-02 – US-02 Vào lobby và tham gia phòng

**Plan from the agent:** Đề xuất ban đầu gồm 6 bước, trong đó muốn cài thêm `zustand`, `react-router-dom` để tách nhiều trang URL và sửa `server/prisma/schema.prisma` thêm cột `joinCode`, `players` vào SQLite.

**What we changed in the plan:**
- Loại bỏ `zustand` và `react-router-dom` (ngoài phạm vi cần thiết của Lab 03, chỉ dùng state React sẵn có và thanh chuyển tab gọn nhẹ để giữ diff nhỏ nhất).
- Không sửa `schema.prisma` để tránh xung đột migration với US-01 và tuân thủ kiến trúc dự án: trạng thái phòng chờ đang hoạt động giữ trong RAM (`LobbyStore`), còn SQLite giữ cấu hình phòng M1.
- Chia nhỏ thành 4 bước độc lập: (1) `LobbyStore` trong RAM, (2) Socket.IO handlers + Vite proxy, (3) UI Lobby & Phòng chờ, (4) kiểm thử tự động `us02-lobby.test.ts`.

**What the agent got wrong:**
- Ở bản nháp đầu của `LobbyStore`, agent gán cứng độ dài mã `6`, sức chứa `2`/`8` và dùng bảng chữ cái có cả `0`, `O`, `1`, `I` dễ gây nhầm khi đọc mã phòng. Đã yêu cầu tách thành hằng số `ROOM_CODE_LENGTH`, `MAX_PLAYERS_BY_GAME` và loại các ký tự dễ nhầm khỏi `ROOM_CODE_ALPHABET`.
- Khi người chơi cuối cùng rời phòng, phòng bị xóa khỏi `Map` nên lần thử tham gia lại chỉ báo chung là không tồn tại. Đã bổ sung tập `expiredCodes` để trả về đúng thông báo `"Mã phòng đã hết hiệu lực."` sát với AC2.

**Prompt that worked well:** `"Implement US-02 from docs/PRD.md. Follow CLAUDE.md. Number the steps so each step leaves the app runnable, and save the approved plan to docs/notes/us-02.md before writing code."`

**What I learned:** Duyệt kế hoạch ở Plan Mode giúp chặn sớm các thư viện thừa và tránh sửa DB không cần thiết; đọc kỹ diff từng bước giúp phát hiện ngay các hằng số bị hard-code và thiếu sót ở edge case mã phòng hết hạn.

**Rule added to CLAUDE.md:** `"Thực hiện từng bước nhỏ trong kế hoạch; lưu kế hoạch và tiến độ vào docs/notes/us-XX.md; không refactor các file ngoài phạm vi user story hiện tại."`

---

## 2026-12-02 – US-06 Trao đổi trong phòng (Chat)

**Plan from the agent:** Đề xuất 3 bước thêm sự kiện `chat:send` / `chat:message`, component `RoomChat` và bộ test kiểm tra gửi tin nhắn hợp lệ / không hợp lệ.

**What we changed in the plan:**
- Yêu cầu ghi rõ cách kiểm chứng AC2 cho cả hai vế: (a) gửi nội dung toàn khoảng trắng và (b) người đang ở Phòng A cố tình gửi sự kiện `chat:send` kèm mã của Phòng B.
- Bổ sung giới hạn `MAX_CHAT_HISTORY = 100` tin nhắn trong RAM và `MAX_CHAT_MESSAGE_LENGTH = 300` ký tự để tránh tràn bộ nhớ.

**What the agent got wrong:**
- Phiên bản nháp đầu của handler chỉ kiểm tra `socket.rooms.has(code)` mà chưa đối chiếu hai chiều với `socketToRoom` và danh sách `room.players` trong `LobbyStore`. Đã sửa lại trong `LobbyStore.addChatMessage` để máy chủ kiểm tra nghiêm ngặt cả `socketToRoom.get(socketId) === normalizedCode` lẫn thông tin `sender` trong `room.players`.

**Prompt that worked well:** `"For AC2, verify both cases explicitly in server/tests/us06-chat.test.ts: a player in Room A sending to Room B's code, and a player sending whitespace-only text."`

**What I learned:** Với ứng dụng Socket.IO thời gian thực, không bao giờ tin `roomCode` do client gửi lên — server bắt buộc đối chiếu tư cách thành viên từ state trong RAM trước khi phát sự kiện.

**Rule added to CLAUDE.md:** `"Mọi sự kiện Socket.IO phải validate payload đầu vào bằng Zod và kiểm tra socket.id có thuộc đúng phòng trên máy chủ trước khi xử lý."`

---

## 2026-12-02 – Lab 04 Testing with AI & US-03 Chơi Caro (Test-First)

**Plan from the agent:** Thiết lập Vitest + Supertest (server với `server/.env.test`), Vitest + Testing Library + `jsdom` (client), Playwright E2E và GitHub Actions CI; sau đó viết test đỏ cho `US-03` trước rồi mới cài đặt module `caroEngine` (`15×15`) và `CaroBoard`.

**What we changed in the plan:**
- Bắt buộc cấu hình `fileParallelism: false` trong `server/vitest.config.ts` và thêm `!.env.test` vào `.gitignore` để `server/.env.test` không bị chặn bởi quy tắc `.env.*`.
- Yêu cầu dùng nhiều bộ tọa độ khác nhau (ngang, dọc, chéo phụ) trong test `US-03` để chặn hoàn toàn khả năng hard-code kết quả.

**What the agent got wrong (caught by tests):**
- Sau khi viết code cho `US-03`, 3 test xanh nhưng test AC1 đầu tiên trong `us03-caro.test.ts` báo đỏ (`expected null to be 'X'` ở phía người chơi `O`). Đọc log phát hiện `game:start` phát dư sự kiện `game:state` rỗng trùng với `room:updated`, làm gói rỗng đến sau khi client `O` đăng ký lắng nghe nước đi đầu tiên. Đã xóa dòng emit dư trong `lobby-handlers.ts` mà không chạm vào file test.
- Ở bài unit test kiểm tra bàn cờ hòa 225 ô, mẫu bàn cờ kẻ ô `2×2` ban đầu vô tình tạo đường chéo chính toàn quân `X`; đã đổi sang công thức chẵn lẻ `(Math.floor(row / 2) + col) % 2` (độ dài chuỗi liên tiếp tối đa mọi hướng chỉ là 2) để kiểm tra chính xác nhánh `DRAW`.

**Weak test found and fixed:**
- Trong `server/tests/us02-lobby.test.ts`, kiểm tra mã phòng không tồn tại ban đầu chỉ ghi `expect(unknownAttempt.ok).toBe(false)`. Đã siết chặt thành `expect(unknownAttempt).toEqual({ ok: false, error: 'Mã phòng không tồn tại hoặc đã hết hiệu lực.' })` kèm kiểm tra `store.getRoom('ZZZZZZ')` là `undefined`.

**Prompt that worked well:** `"Implement US-03 so that the tests in server/tests/us03-caro.test.ts pass. You must NOT modify the test files. Use separate coordinate sets and verify server-side turn and bounds rules."`

**What I learned:** Viết test chặt trước khi code giúp phát hiện ngay lỗi bất đồng bộ tinh vi trên WebSocket mà mắt thường khó thấy khi bấm tay trên giao diện.

**Rule added to CLAUDE.md:** `"Không bao giờ tự ý sửa, xóa hoặc thêm .skip vào file test để làm test pass khi chưa hỏi; kiểm thử server luôn dùng server/.env.test (test.db) và chạy tuần tự (fileParallelism: false)."`

---

## 2026-12-04 – Lab 05 Extending Your Agent & US-04 Vẽ đoán chữ (Pictionary)

**Automations built:**
- `.claude/commands/test-and-fix.md`: Slash command tự động vòng chạy test → sửa code nguồn (cấm đụng `tests/`/`e2e/`, tối đa 3 vòng, chỉ pre-approve `Bash(npm test *)`).
- `.claude/agents/code-reviewer.md`: Subagent chỉ đọc (`disallowedTools: Edit, Write`) rà soát diff theo `docs/PRD.md` và `CLAUDE.md`.
- `.mcp.json` + `tools/mcp-pictionary-words/pictionary-words-mcp.mjs` (Part E bonus): Kết nối Playwright MCP và tự viết MCP server 3 tool (`list_word_categories`, `search_words`, `check_word_pack_quality`) kiểm định bộ từ 120 từ tiếng Việt với thông báo lỗi thân thiện.

**How the automations helped on Feature 4 (US-04 Pictionary):**
- Chạy `pictionary-words` MCP (`check_word_pack_quality`) xác nhận ngay `120` từ tiếng Việt không bị trùng lặp sau khi bỏ dấu và không có mục rỗng.
- Viết trước 3 kịch bản test đỏ trong `server/tests/us04-pictionary.test.ts` (AC1 ẩn từ khóa & phát nét vẽ, AC2 đối chiếu không dấu/hoa thường & không lộ đáp án vào chat người khác, AC3 kết thúc vòng hiện đáp án & chuyển lượt/bảng điểm), sau đó triển khai `pictionaryEngine` và dùng quy trình `/test-and-fix` đưa toàn bộ lên xanh mà không sửa file test.
- Khi rà soát theo checklist của `code-reviewer`, phát hiện thêm 1 rủi ro `HIGH`: người chơi có thể vô tình gõ đáp án đúng vào kênh `chat:send` thay vì `guess:submit` khiến đáp án lọt sang người khác → đã chặn thêm ở `LobbyStore.addChatMessage`.

**What I learned:** Đóng gói quy trình lặp lại thành slash command + read-only subagent giúp giữ kỷ luật nhất quán giữa mọi thành viên, nhưng vẫn phải ý thức rõ giới hạn an toàn (prompt không phải rào chắn cứng; cấp `Bash` vẫn cần duyệt lệnh; MCP server chỉ nên dùng nguồn tin cậy và nguyên tắc quyền tối thiểu).

---

## 2026-12-04 – Lab 06 Rapid UI with AI + M2 MVP Checkpoint

**Part A – UI Exploration (2 options):**
- Viết design prompt bằng dữ liệu mẫu tiếng Việt thật (tên phòng dài, mã phòng 6 ký tự, số người `1/2` và `4/8`) để tạo 2 phương án đối lập: **Option A (Compact List)** và **Option B (Responsive Card Grid + Game Filter Pills)**.
- Chấm điểm theo tiêu chí PRD (`docs/ui/ui-comparison.md`): Option B đạt `12/12` (so với `9/12` của Option A) vì cho thấy ngay loại trò chơi, mã phòng và độ đầy trên cả desktop lẫn màn hình `375px`.

**Part B – Integration & Mini Design System (zero server changes):**
- Tách component `client/src/components/generated/LobbyRoomCardGrid.tsx`, nối trực tiếp với danh sách `publicRooms` từ Socket.IO thật (xóa hoàn toàn mock data), bổ sung 3 trạng thái `loading / error / empty` mà bản prototype ban đầu không có.
- Xây dựng `client/src/styles/tokens.css` (Teal `#0f766e` primary, Amber accent, thang xám đạt tương phản WCAG AA `≥ 4.5:1`, 3 cỡ chữ, thang spacing 4–32px) và refactor toàn bộ `client/src/styles.css` sang dùng `var(--...)`; bổ sung mục `## UI rules` vào `CLAUDE.md`.
- Giữ nguyên 100% mã nguồn trong `server/` và toàn bộ accessible labels để E2E từ Lab 04 chạy xanh không lỗi.

**Part C – Responsive 375px, Accessibility & MVP Feedback:**
- Kiểm toán accessibility và bổ sung skip-to-content link, `aria-current="page"`, `aria-pressed`, `role="progressbar"` và `aria-label` rõ ngữ cảnh cho từng nút Tham gia.
- Viết thêm kiểm thử tự động `e2e/responsive-a11y.spec.ts` kiểm tra `0px` cuộn ngang ở `375×667`, đầy đủ `<label>` và điều hướng bằng bàn phím (`Tab`/`Enter`).
- Chuyển các góp ý MVP thành issue `mvp-feedback` tại `docs/mvp-feedback-issues.md` và cập nhật bảng đổi vai (Tech lead → Security & DevOps lead) trong `README.md` + `docs/handover.md`.

---

## 2026-12-09 – Lab 07 Secure AI Code (Security & DevOps Lead)

**Part A – Scans & Audit:**
- Chạy `npm audit --workspaces` thật trên lockfile dự án: ghi nhận 7 cảnh báo `high` xuất phát từ 3 gói phụ thuộc gián tiếp (`deepmerge-ts` và `effect` nằm dưới `prisma@6.19.3` dev CLI; `ws` nằm dưới `engine.io-client` / `socket.io-client`).
- Chạy đánh giá AI security review độc lập toàn bộ `server/src/`, `client/src/`, `tools/mcp-pictionary-words/` trước khi sửa code và lưu ảnh chụp tại `docs/notes/ai-security-review.md`.
- Khởi tạo `.semgrepignore` và chạy kiểm thử Semgrep cục bộ (máy Windows chưa bật Docker Desktop Linux daemon nên không chạy được container cục bộ; đã cấu hình chạy trực tiếp container `semgrep/semgrep` trong `.github/workflows/ci.yml` và kết hợp bộ kiểm tra quy tắc tĩnh OWASP JS/TS/React/Prisma cục bộ).

**Part B & C – Triage & 3 Root-Cause Fixes (Red → Green):**
- Viết trước 4 test bảo mật trong `server/tests/security-fixes.test.ts` và xác nhận tất cả đều **đỏ (`4 failed`)** trên mã nguồn Lab 06 trước khi viết bản vá.
- **F1 (HIGH – IDOR `/api/rooms/:id`):** Thêm cột `ownerId` qua Prisma migration (`20261209000000_add_room_owner`), dùng `publicRoomSelect` ẩn hoàn toàn `ownerId` khỏi phản hồi công khai, kiểm tra `existing.ownerId === callerId` trên máy chủ cho `PUT`/`DELETE` (trả `403`), và cập nhật `client/src/rooms-api.ts` sinh UUID định danh bằng Web Crypto.
- **F2 (HIGH/MEDIUM – Socket.IO Brute-force & RAM DoS):** Thêm `SocketRateLimiter` sliding-window theo `socket.id` cho `guess:submit`, `chat:send`, `room:create`, `draw:stroke` và thêm trần bộ nhớ `MAX_STROKES_PER_ROUND = 500`, `MAX_ACTIVE_ROOMS = 200`, `MAX_EXPIRED_CODES = 1000`.
- **F3 (MEDIUM – HTTP Security Headers, Zod `:id` & Socket.IO Buffer/CORS):** Bổ sung 5 header bảo mật chuẩn (`nosniff`, `DENY`, `no-referrer`, `same-origin`, `Permissions-Policy`), validate `req.params.id` bằng `roomIdParamSchema`, giới hạn `maxHttpBufferSize = 32 KB` và cấu hình `ALLOWED_ORIGINS` không chấp nhận `*`.
- Xác nhận toàn bộ 29 test (gồm 4 test `security-fixes.test.ts` giữ nguyên 100% không chỉnh sửa) chuyển xanh mà không dùng `// nosemgrep`, `eslint-disable`, `@ts-ignore` hay `.skip`.

**What I caught during code review:**
- Khi rà soát diff `LobbyStore.joinRoom`, phát hiện điều kiện `this.rooms.size >= MAX_ACTIVE_ROOMS` bị đặt nhầm vào cả `joinRoom` (dù tham gia phòng có sẵn không làm tăng số phòng); đã gỡ khỏi `joinRoom` và chỉ giữ tại `createRoom`.
- Khi rà soát `client/src/rooms-api.ts`, phát hiện fallback UUID tĩnh `'00000000-0000-4000-8000-000000000001'` có thể gây trùng `ownerId` nếu trình duyệt thiếu `randomUUID`; đã đổi sang sinh ngẫu nhiên bằng `crypto.getRandomValues`.

**Part D & E – Prompt Injection & Prevention:**
- Phân tích bề mặt tấn công Prompt Injection cho agent của nhóm (GitHub issues `mvp-feedback`, trang web lấy qua Playwright MCP, README gói npm, tên phòng/tin nhắn chat trong DB) và ghi nhận biện pháp phòng thủ vào `docs/security-report.md`.
- Bổ sung job `security` (`semgrep/semgrep --config auto --error`) + `npm audit --audit-level=high` vào `.github/workflows/ci.yml` và thêm mục `## Security rules` vào `CLAUDE.md`.
