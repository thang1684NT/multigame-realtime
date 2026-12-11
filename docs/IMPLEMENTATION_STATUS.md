# Trạng thái triển khai P0–P2

> Cập nhật 11/12/2026. Phạm vi người dùng xác nhận: hoàn chỉnh P0–P2, giữ P3 trong roadmap. Mã/cấu hình chỉ thay đổi trong thư mục dự án hiện hành.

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
| P2 bot | Hoàn thành | Caro/Chess easy/medium/hard, giới hạn tài nguyên, chỉ Casual |
| P2 rank/mùa/thành tích | Hoàn thành | Leaderboard tối thiểu 3 Ranked, season/reset mềm, achievement và notification/inbox |
| P2 party/matchmaking | Hoàn thành | Party create/join/leave, giữ nhóm cùng trận, Casual/Ranked, chặn account trùng/guest Ranked/người block nhau |
| P2 contract/anti-cheat | Hoàn thành | GameDefinition, shared DTO/Zod, luật/quyền/lượt server, rate limit Redis, action ID cache và bảo vệ Ranked |
| P3 | Roadmap | Chưa triển khai tournament/team/voice/PWA/analysis/bot Pictionary/economy-cosmetic |

## Kiểm chứng ngày 11/12/2026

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
- Bot cơ bản, không phải Stockfish/engine thi đấu. Avatar dùng HTTPS URL; không có upload Storage, OAuth hoặc email recovery.
- Chat chưa có retention job xóa định kỳ; chỉ thành viên hiện tại của room còn tồn tại đọc history. Soft-delete moderator giữ bằng chứng audit.
- P3 giữ nguyên roadmap, không đánh dấu hoàn thành.

