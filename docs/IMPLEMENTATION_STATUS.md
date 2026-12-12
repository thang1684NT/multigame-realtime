# Trạng thái triển khai P0–P2

> Cập nhật 12/12/2026. Phạm vi người dùng xác nhận: hoàn chỉnh P0–P2, giữ P3 trong roadmap; bổ sung Chess Elo/Stockfish trên `feat/chess-elo-stockfish`. Mã/cấu hình chỉ thay đổi trong thư mục dự án hiện hành.

## Quyết định đã áp dụng

React/Vite + TypeScript; Node.js/Express + Socket.IO. Supabase PostgreSQL schema multigame, Prisma Code First; Upstash Redis TLS. Đăng ký/đăng nhập nội bộ bằng username/email + mật khẩu bcrypt/cookie HttpOnly; không Supabase Auth, Next.js hoặc MongoDB. Secrets lưu apps/server/.env và được Git ignore.

## Cập nhật kiến trúc và UI

Hai ứng dụng đã chuyển vào `apps/client` và `apps/server`; routes/features/providers, modules/gateways/repositories đã được tách. Xem [ARCHITECTURE.md](ARCHITECTURE.md) và [UI_UPDATE_STATUS.md](UI_UPDATE_STATUS.md) để biết phần đã kiểm chứng và giới hạn. Gate 95% visual và yêu cầu tách toàn bộ persistence vẫn chưa nghiệm thu.

## Đối chiếu triển khai

| Giai đoạn/nhóm | Trạng thái | Phần triển khai |
|---|---|---|
| P0 foundation | Hoàn thành | Workspaces apps/client/apps/server/contracts, PostgreSQL migrations, Redis, guest session ổn định trong React StrictMode |
| P0 phòng/lobby | Hoàn thành | Public/private/code/password, lọc game, ready/config/lock/spectator, host và thông báo hệ thống, mẫu cấu hình lưu DB |
| P0 Caro | Hoàn thành | 15×15, luật/lượt server, thắng/hòa, result/rematch, clock/history, resign/draw, undo Casual có đồng thuận |
| P0 Pictionary | Hoàn thành | 3–8 người, canvas batching, private secret, guess tiếng Việt/điểm tốc độ/hint, server timeout/reveal/đổi vòng/rematch |
| P0 chat/reconnect | Hoàn thành | Chat commit trước ack, idempotency, history cursor/quyền phòng; grace 60s, account identity và room/state snapshot |
| P1 account | Hoàn thành | Register/login/logout, mật khẩu băm, revoke socket/session, profile/avatar URL/settings, cooldown đổi tên, role server |
| P1 Chess | Hoàn thành | Legal move/castling/en passant/promotion, checkmate/draw, clock/increment, resign/offer draw, rematch/PGN |
| P1 kết quả/rank/replay | Hoàn thành | Match/action/result persistence, stats/Elo transaction một lần; Caro/Chess replay theo move, Pictionary canvas/kết quả vòng cuối |
| P1 social/moderation | Hoàn thành | Bạn bè/accept/block/invite, spectator, reaction, host mute, client hide, report, moderator hide/ban, admin catalog/words/audit |
| P2 bot | Hoàn thành | Caro easy/medium/hard; Chess Stockfish 19 với Elo luyện tập 500–3000 và bot do hệ thống ghép Ranked sau 30 giây |
| P2 rank/mùa/thành tích | Hoàn thành | Caro/Pictionary giữ leaderboard 3 Ranked; Chess có Elo/mùa độc lập Blitz/Rapid/Long, 10 trận phân hạng, 8 huy hiệu và bảng mốc Elo |
| P2 party/matchmaking | Hoàn thành | Party create/join/leave, giữ nhóm cùng trận, Casual/Ranked, chặn account trùng/guest Ranked/người block nhau |
| P2 contract/anti-cheat | Hoàn thành | GameDefinition, shared DTO/Zod, luật/quyền/lượt server, rate limit Redis, action ID cache và bảo vệ Ranked |
| P3 | Roadmap | Chưa triển khai tournament/team/voice/PWA/analysis/bot Pictionary/economy-cosmetic |

## Kiểm chứng Chess Elo/Stockfish ngày 12/12/2026

Chi tiết vận hành và mốc rank: [CHESS_ELO.md](CHESS_ELO.md). Engine và cache công cụ được cài trong worktree trên ổ D. Theo yêu cầu bổ sung của người dùng ngày 12/12/2026, đã triển khai migration `20261212010000_chess_elo_pools` lên Supabase schema `multigame` bằng wrapper `npm run db:setup`.

| Kiểm tra | Kết quả |
|---|---|
| Server Vitest | PASS: 86 test / 22 file, SQLite riêng, không Supabase/Redis cloud |
| Client Vitest | PASS: 22 test / 10 file |
| Lint và build | PASS: ESLint, TypeScript server/client, Vite production build |
| Prisma | Schema PostgreSQL hợp lệ; migration thêm bảng/cột đã đối chiếu với schema và deploy Supabase thành công |
| Supabase sau deploy | PASS: cả 7 migration đã áp dụng; checksum đúng; 4 bảng Chess/bot và cột `MatchRecord.chessPool` truy vấn được; số lượng bản ghi tài khoản/phòng/trận/Rating/RatingChange cũ không đổi |
| Dịch vụ cloud sau deploy | PASS: PostgreSQL connected; Redis TLS PONG |
| Playwright | 7/8 PASS; cả 2 kịch bản mới đều PASS |
| Responsive | Rank guide hai theme và bàn cờ luyện tập ở 375px không cuộn ngang |
| Stockfish UCI | Nước đi hợp lệ ở 500/1500/3000; hủy job, custom FEN/promotion; không sửa trạng thái authoritative |
| Khai cuộc | Lấy mẫu 8 lần/mức 500/1500/3000 có 6/4/3 nước đầu khác nhau; không phải bằng chứng hiệu chỉnh Elo |

Test E2E cũ `e2e/platform-flow.spec.ts:41` vẫn đòi heading “Hẹn gỡ ván sau!”, trong khi component `MatchResult` trên cả nhánh gốc `development` và nhánh này dùng “Bạn đã thua ván này”. Test gốc được giữ nguyên, không thêm skip hay sửa assertion. Trace ở `test-results/`, báo cáo ở `playwright-report/`; ảnh mới ở `artifacts/chess-ranks-375-dark.png`, `artifacts/chess-ranks-375-light.png` và `artifacts/stockfish-practice-375.png`.

Các regression mới bao gồm: ghép người trước bot kể cả đã chờ 30 giây; block người chơi; tách pool và placement; hủy khi đang đọc DB; giới hạn lệnh tìm trận theo socket nhưng vẫn cho hủy; khôi phục delta khi snapshot commit trước; transaction không tính điểm lặp; bot cũng cập nhật Elo; preset không tự bỏ lượt; cấm khởi động lại/cấu hình phòng hệ thống; chặn mass assignment; reload không giữ hộp join che giao diện.

Giao diện Chess Ranked được bố trí lại thành thẻ huy hiệu/Elo/tiến trình, khu đấu đơn và hành trình 8 bậc hạng. Bộ chọn Blitz/Rapid/Long dùng 3 ô ngang với biểu tượng, đồng hồ lớn và màu theo thể thức; bỏ các mô tả lặp, số bước, nút Chơi ngay và dòng mô tả ghép bot trên tab này. Khách có nút tìm trận bị khóa cùng liên kết đăng nhập; Elo cũ vẫn hiển thị riêng khi chưa có rating từng thể thức. Kiểm chứng sau cập nhật: 22/22 client test, lint, build và 2/2 Chess E2E đạt; chọn bằng bàn phím và các viewport 1440/768/375px không cuộn ngang, không lỗi JavaScript. Ảnh bố cục mới: `artifacts/ranked-redesign-1440-dark.png`, `artifacts/ranked-redesign-375-dark.png`, `artifacts/ranked-redesign-375-light.png`.

## Kiểm chứng trước đó ngày 11/12/2026

| Kiểm tra | Kết quả |
|---|---|
| npm test | PASS: 69 test (58 server, 11 client) |
| npm run test:e2e | PASS: 4 kịch bản |
| npm run build | PASS: TypeScript backend/frontend và Vite production build |
| npm run lint | PASS |
| npm audit --audit-level=moderate | 0 vulnerabilities |
| npm run db:status | 4 migrations, database schema up to date |
| npm run services:check | PostgreSQL connected; Redis TLS PONG |
| npm run smoke:cloud | PASS: native accounts, authenticated sockets, Redis limit, durable chat/reactions, private-room access, Chess checkmate/PGN và Elo; cleanup dữ liệu thử riêng |

Các ca regression mới bao gồm: bcrypt/role injection, friend accept/block ownership; room recovery/spectator; Elo idempotency/action retry; report quyền phòng và tin moderator ẩn không xuất hiện lại; party Ranked/Pictionary secret/timer; bot và backend restart recovery; luật castling/en passant; contract không lộ secret; React StrictMode không tạo trùng phiên.

E2E gồm: mẫu phòng CRUD + Caro hai browser; account thường + Chess checkmate + reload/history/PGN; Pictionary ba browser vẽ/giấu đáp án/reload/guess/đổi vòng/rematch; responsive 375px/keyboard/labels.

Semgrep có workflow CI; chưa chạy lại Semgrep cục bộ trong lần kiểm chứng này. Không coi npm audit là thay thế SAST hoặc load test.

## Chính sách vận hành và giới hạn đã ghi nhận

- Một backend Node; chưa có adapter nhiều instance, worker pool hoặc production load test. Presence/rate limit dùng Redis; room/queue đang xử lý ở RAM và snapshot PostgreSQL.
- Snapshot gộp theo mutation và chu kỳ tối đa 5 giây. Casual khôi phục từ snapshot; Ranked đang dở khi restart được ABORTED, không Elo vì snapshot có thể trễ. Kết quả đã commit không tính lại.
- Reconnect giữ chỗ 60 giây. Caro/Chess xử thua khi hết grace và còn đối thủ; Pictionary hoặc ván không còn đối thủ hủy, không Elo. Spectator disconnect không kết thúc ván.
- Replay Pictionary cơ bản chỉ có canvas/kết quả cuối; chưa có timeline toàn bộ từng nét của mọi vòng.
- Chess dùng Stockfish 19 trong một tiến trình UCI có giới hạn; Elo 500–3000 là mục tiêu sức mạnh nội bộ, chưa hiệu chỉnh bằng tập đấu lớn. Caro giữ bot cơ bản. Avatar dùng HTTPS URL; không có upload Storage, OAuth hoặc email recovery.
- Chat chưa có retention job xóa định kỳ; chỉ thành viên hiện tại của room còn tồn tại đọc history. Soft-delete moderator giữ bằng chứng audit.
- P3 giữ nguyên roadmap, không đánh dấu hoàn thành.

