# Technical plan – Multigame React/Node

> Cập nhật 11/12/2026. P0–P2 là phạm vi triển khai, P3 là roadmap. Chức năng: [ROLE_FUNCTION_PLAN.md](ROLE_FUNCTION_PLAN.md); kiểm thử: [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## 1. Kiến trúc hiện hành

| Thành phần | Công nghệ và trách nhiệm |
|---|---|
| apps/client/ | React + Vite + TypeScript; lobby/phòng, ba game, canvas/chat, account/community/admin |
| apps/server/src/ | Node.js + Express + Socket.IO; auth, authorization, luật game, clock, orchestration và persistence |
| apps/server/src/games/ | Engines thuần, GameDefinition và bot providers; không import UI/Prisma |
| packages/contracts/ | Shared public DTO/types và Zod schemas cho room/action |
| Supabase PostgreSQL | Schema riêng multigame, Prisma 6 Code First; account/session, chat, snapshot, match/replay, rating/social/admin |
| Upstash Redis TLS | Presence TTL và fixed-window rate limit theo account/event |
| Test storage | SQLite schema/generated client riêng; test.db cho Vitest, e2e.db cho Playwright |

Frontend truy cập /api và /socket.io qua cùng origin; Vite proxy khi dev. Backend là process sống lâu giữ room state/queue/timer. Bản hiện hành chạy một backend. Không dùng Next.js, MongoDB hoặc Supabase Auth.

## 2. Xác thực và quyền

- Đăng ký username/email/password, đăng nhập bằng username hoặc email; bcrypt cost 12, giới hạn mật khẩu 10 ký tự đến 72 byte khi tạo/đổi.
- Token ngẫu nhiên 256-bit, lưu SHA-256 ở Session; cookie multigame_session HttpOnly, SameSite=Lax, Secure khi NODE_ENV=production, hạn 30 ngày. Không đưa raw token vào JSON public.
- Guest cũng có Account + Session; đăng ký chuyển guest thành account và giữ membership. Client gộp bootstrap request, hủy auto-connect của component đã unmount để tránh race React StrictMode.
- Socket xác thực cookie/Bearer từ handshake, server suy ra account. Logout, đổi mật khẩu và ban thu hồi session/socket; kiểm tra lại phiên theo chu kỳ trên event.
- Role PLAYER/MODERATOR/ADMIN do DB quyết định; host do room state quyết định. Cấp quyền bằng CLI admin.ts, không có public role assignment API.
- HTTP mutation và WebSocket kiểm tra Origin allowlist; Zod strict schemas, body/socket caps và rate limit. Account ID, role, rating/result không nhận từ client như dữ liệu đáng tin.

## 3. Dữ liệu và Code First

Schema chuẩn: [schema.prisma](../apps/server/prisma/schema.prisma). Các model:

| Nhóm | Models |
|---|---|
| Identity | Account, Session |
| Room/chat | Room (mẫu cấu hình), RuntimeSnapshot (room/membership/state JSONB), LiveRoom, ChatMessage, ChatReaction |
| Kết quả | MatchRecord (participants/config/actions/finalState/result JSONB), Rating, RatingChange |
| Social | Friendship, Party, Notification |
| Moderation | Report, AuditLog, PlatformConfig |
| P2 | Achievement, Season, SeasonRating |

Các đề xuất bảng nhỏ trước đây được gộp vào JSONB khi không cần truy vấn độc lập. Cột cần unique/filter/index như account/game, room cursor, session hash, rating change và friendship pair vẫn có constraint riêng.

Quy trình Code First:

1. Sửa apps/server/prisma/schema.prisma.
2. npm run db:diff -- ten_thay_doi: sinh migration SQL từ schema hiện tại, không tự áp dụng.
3. Review SQL; npm run db:migrate áp dụng migration đã review lên PostgreSQL.
4. npm run db:generate và npm run db:status.

Không dùng db pull, db push hoặc reset trên cloud. db:dev (Prisma migrate dev) chỉ dành cho DB phát triển riêng. Migrations SQLite cũ giữ trong legacy-sqlite-migrations, không chạy lên PostgreSQL. Test setup tự sinh SQLite variant/client riêng và chỉ push DB test cục bộ.

Hiện có bốn migration PostgreSQL: foundation; accounts/chess/platform; party/ranked games; chat reactions/moderation.

## 4. Snapshot, event và kết quả

- Node giữ state đang chơi. Snapshot PostgreSQL gộp các mutation và flush nền tối đa 5 giây; không ghi mỗi mouse move. Chat:send lưu riêng trước ack.
- room:updated có version. Caro/Chess action có clientActionId; cache ack theo account + match trong 120 giây, kèm kiểm tra luật/lượt chống replay. MatchRecord.actions lưu thứ tự server, actor/payload/time.
- Chưa có sequence tổng hoặc event sourcing cho tất cả event. Pictionary replay cơ bản hiển thị kết quả/canvas vòng cuối; Caro/Chess replay theo từng move, Chess xuất PGN.
- Match finish dùng transaction: đổi IN_GAME thành FINISHED có guard, cập nhật thống kê, Elo, RatingChange/SeasonRating/Achievement/Notification. Unique match/account và guard trạng thái chống tính lặp khi retry.
- Clock/deadline server authoritative; client chỉ ước lượng hiển thị. Pictionary timer 250ms, platform clock 500ms.
- Reconnect giữ account/slot 60 giây và thay socket ID xuyên suốt game state. Snapshot có password hash/secret nội bộ, chỉ serialize DTO đã lọc ra client.
- Casual khôi phục snapshot và tính thời gian thực sau restart. Ranked đang dở được ABORTED, không Elo vì snapshot có thể trễ; kết quả đã commit không thay đổi. Spectator disconnect không xử thua người chơi.
- Phòng chờ/đã xong hết hạn sau 30 phút không hoạt động.

## 5. Chat, Redis và moderation

1. Client gửi code/text/clientMessageId; backend kiểm tra phiên, membership, mute, độ dài, rate và secret Pictionary.
2. ChatMessage commit vào PostgreSQL, unique theo room/sender identity/clientMessageId; retry trả cùng ID, khác nội dung báo conflict.
3. Sau commit mới ack/broadcast chat:message. Tin hệ thống/guess cũng được lưu cùng snapshot/persistence, không phát raw đáp án đúng đang chơi.
4. chat:history trước cursor, tối đa 50 tin, sắp theo sentAt/id. Chỉ thành viên hiện tại đọc; không mở history public qua room code.
5. Reaction unique message/account/emoji; soft-delete moderator được lọc khỏi live state/history/restore và không bị retry làm xuất hiện lại. Report message gắn sender account do backend suy ra.

Redis dùng rediss:// qua TCP/TLS. Presence TTL 90 giây, refresh 30 giây. Rate limit atomic INCR/EXPIRE theo account/event; có limiter cục bộ và caps bộ nhớ bổ sung. Redis không giữ bản duy nhất của chat/result. Không có adapter Socket.IO liên server ở bản này.

## 6. Games và bot

- Caro: engine 15×15, five-in-row, clock, history, resign/draw; undo đồng thuận Casual.
- Pictionary: 3–8 người, stroke batching/payload/rate cap, private drawer word, chuẩn hóa tiếng Việt, điểm tốc độ, hint, timeout/reveal và bộ từ admin.
- Chess: chess.js xác minh luật/SAN/FEN/PGN, clock/increment, promotion/checkmate/draw/resign.
- GameDefinition cung cấp schema, validate/apply/outcome, serialization/visibility và botProvider. Shared public contracts ở packages/contracts; adapter DB nằm ngoài engine.
- Bot Caro ưu tiên thắng/chặn và heuristic theo độ khó; Chess random/material/minimax nông với budget 80ms. Bot chỉ Casual; không tích hợp engine GitHub/Stockfish hoặc model ngoài.

## 7. HTTP API hiện hành

Mọi endpoint dưới /api:

| Nhóm | Endpoint chính |
|---|---|
| Auth | POST /auth/guest, /auth/register, /auth/login, /auth/logout; GET/PATCH /me; POST /me/password |
| Mẫu phòng | GET/POST /rooms, GET/PUT/DELETE /rooms/:id; ownership từ session, X-Client-ID chỉ test |
| Social | GET /players, /players/:id, /friends; POST /friends; PATCH /friends/:id; POST /reports |
| History/rank | GET /matches, /matches/:id, /leaderboards?game=CHESS&seasonId=..., /seasons |
| Party | GET /parties/mine; POST /parties, /parties/:code/join, /parties/:code/leave |
| Notification | GET /notifications, PATCH /notifications/:id |
| Catalog | GET /catalog |
| Admin/moderator | /admin/stats, /admin/users (+ /:id/ban, /revoke, /role, /profile, /password), /admin/users-bulk, /admin/reports/:id, /admin/messages/:id/hide (cần lý do), /admin/rooms/:code/kick, /admin/rooms/:code/close, /admin/export/:kind |
| Admin | /admin/seasons, /admin/catalog, /admin/words; bộ lọc /admin/chat-filter |
| Health | GET /health |

Private replay chỉ participant được đọc; public replay chỉ sau khi kết thúc. API public không trả password/session hashes hoặc email riêng tư.

## 8. Socket.IO contract

| Nhóm | Event |
|---|---|
| Room | lobby:list, room:create/join/leave, room:ready/configure/moderate/bot/invite, game:start, state:sync |
| Gameplay | caro:move/draw/undo, chess:move/draw, match:resign, draw:stroke/clear, guess:submit, round:end |
| Chat | chat:send/history/react |
| Matchmaking | matchmaking:join/cancel, game/mode/partyCode tùy chọn |
| Server | session:ready/expired, lobby:rooms, room:updated/kicked, game:state, pictionary:state, chat:message/reaction/hidden, draw:stroke/clear, round:end |

Giữ dấu hai chấm của giao thức có sẵn. Payload strict Zod; ack dạng ok/error hoặc result. Callback được kiểm tra kiểu để packet sai không làm crash server. Client có timeout khi chờ ack.

## 9. Cấu hình và chạy

Secrets chỉ trong apps/server/.env, được Git ignore; frontend không có credentials database/Redis.

| Biến | Ý nghĩa |
|---|---|
| DATABASE_HOST/PORT/NAME/USER/PASSWORD/SCHEMA | Loader dựng PostgreSQL URL, encode password; SCHEMA=multigame, TLS require |
| DATABASE_URL | Có thể dùng URL PostgreSQL đã encode thay nhóm biến trên |
| DIRECT_URL | Tùy chọn URL migration; session pooler 5432 có thể dùng khi cần IPv4 |
| REDIS_URL | rediss://default:<TOKEN>@<ENDPOINT>:6379 |
| ALLOWED_ORIGINS | Danh sách origin frontend, phân tách dấu phẩy; không wildcard |
| PORT/HOST | Backend, mặc định 3000/127.0.0.1; đặt HOST phù hợp khi deploy |
| NODE_ENV | production để cookie Secure; dùng HTTPS/reverse proxy cùng origin |

npm ci → npm run db:setup → npm run services:check → npm run dev. Build bằng npm run build; backend build chạy npm start -w server, frontend dist phục vụ static qua reverse proxy chung /api và /socket.io. Không chạy static frontend mà bỏ Node backend.

## 10. Kiểm thử, vận hành và roadmap

Task kỹ thuật/UI tiếp theo và phụ thuộc triển khai được quản lý tại [NEXT_UPDATE_TASKS.md](NEXT_UPDATE_TASKS.md); không coi các task TODO là khả năng đã có của hệ thống.

Vitest/Supertest/Testing Library dùng DB local riêng; Playwright kiểm tra hai/ba trình duyệt, account/Chess/reload/history, Pictionary canvas/secret/guess/rematch và responsive 375px/a11y. Smoke cloud có namespace và account riêng, dọn đúng dữ liệu do chính lần chạy tạo.

Lệnh: npm test; npm run test:e2e; npm run lint; npm run build; npm audit; npm run db:status; npm run services:check. Chi tiết và kết quả ở IMPLEMENTATION_STATUS.md. Secrets không được in log.

Chưa triển khai/kiểm chứng multi-instance adapter, worker pool, production load, Sentry/OpenTelemetry, email recovery, OAuth hoặc Storage upload. Bot là engine cơ bản. Snapshot có thể trễ nên Ranked restart hủy ván. Các giới hạn này phải được xét trước khi vận hành diện rộng.

P3 giữ trong roadmap: tournament/bracket, team mode, voice, mobile/PWA, phân tích ván, bot Pictionary và economy/cosmetic.

