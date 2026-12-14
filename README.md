# Multigame – React + Node.js

Bản triển khai P0–P2 gồm Caro 15×15, Pictionary 3–8 người, cờ vua và cờ tướng (cờ ngửa/cờ úp); tài khoản thường, phòng/khán giả, chat bền vững, reconnect, replay/Elo, bạn bè, bot, party/matchmaking và quản trị. P3 giữ trong roadmap.

Frontend React/Vite + TypeScript; backend Node.js/Express + Socket.IO. Supabase PostgreSQL qua Prisma Code First, schema riêng multigame; Upstash Redis TLS cho presence/rate limit. Không dùng Next.js, MongoDB hoặc Supabase Auth.

## Chạy dự án

Yêu cầu Node.js 24 và npm. Chạy lệnh ở thư mục gốc dự án:

```powershell
. .\scripts\local-env.ps1
npm.cmd ci
# Giữ nguyên apps/server/.env nếu đã có cấu hình.
# Máy mới: copy .env.example sang apps/server/.env rồi điền credentials riêng.
npm run db:setup
npm run services:check
npm.cmd run bot:setup
npm.cmd run bot:setup:xiangqi
npm run dev
```

- Web: [http://127.0.0.1:5180](http://127.0.0.1:5180).
- API/Socket.IO: [http://127.0.0.1:3100](http://127.0.0.1:3100).
- Vào nhanh bằng nickname hoặc mở menu avatar để đăng ký/đăng nhập bằng username/email và mật khẩu.
- Tạo phòng, chia sẻ mã 6 ký tự; chủ phòng mở Cài đặt phòng để đổi game/time/mode, ready, spectator, bot và moderation.
- Ranked cần account và clock. Cờ vua/cờ tướng ưu tiên ghép người, sau 30 giây có thể ghép bot hệ thống có tính Elo; bot tự thêm chỉ Casual.
- Bạn bè/party, lịch sử/replay, leaderboard/mùa và notification ở navigation và menu tài khoản. Mẫu cấu hình đã lưu có nút Dùng mẫu tại sảnh.

## Tài liệu và phạm vi

- [Kế hoạch role/chức năng](docs/ROLE_FUNCTION_PLAN.md).
- [Kế hoạch kỹ thuật và API](docs/TECHNICAL_PLAN.md).
- [Audit, tính năng mới và kiểm thử ngày 14/12/2026](docs/AUDIT_2026-12-14.md).
- [Trạng thái triển khai và kết quả kiểm thử](docs/IMPLEMENTATION_STATUS.md).
- [Task nâng cấp hệ thống và UI](docs/NEXT_UPDATE_TASKS.md).
- [Task hệ thống quản trị: sidebar, dashboard và quản lý người dùng](docs/ADMIN_DASHBOARD_TASKS.md).
- [Kế hoạch ví xu PayOS và shop bộ skin theo game](docs/PAYOS_WALLET_SKIN_BUNDLES_PLAN.md).
- [Task FE làm lại theo mẫu Dark/Light, gate 95%](docs/FE_REDESIGN_TASKS.md).
- [Audit và task BE phòng/bạn bè/lời mời](docs/BE_ROOM_SOCIAL_TASKS.md).
- [Kiến trúc hiện hành](docs/ARCHITECTURE.md).
- [Cờ tướng: luật, privacy, Elo, engine và migration](docs/XIANGQI.md).
- [Quy trình hiệu chỉnh sức mạnh bot cờ tướng](docs/XIANGQI_CALIBRATION.md).
- [Trạng thái UI và ảnh kiểm chứng](docs/UI_UPDATE_STATUS.md).
- [Prisma schema](apps/server/prisma/schema.prisma).

P3 chưa triển khai: tournament, team mode, voice, PWA/mobile, phân tích ván, bot Pictionary và economy/cosmetic.

## Database Code First

Kết nối Supabase: nên dùng transaction pooler (DATABASE_PORT=6543, DATABASE_CONNECTION_LIMIT=8). Server tự thêm pgbouncer=true; migrate/status/diff tự chuyển sang cổng session 5432 (hoặc DIRECT_URL nếu đặt). Session pooler 5432 chỉ có 15 kết nối dùng chung nên dễ báo "max clients reached".

Secrets chỉ nằm trong apps/server/.env, được Git ignore. Frontend không nhận URL/mật khẩu PostgreSQL hoặc Redis. Không cần Supabase anon/service-role key.

Sửa apps/server/prisma/schema.prisma, chạy npm run db:diff -- ten_thay_doi để tạo migration SQL không tự áp dụng; review SQL, sau đó npm run db:migrate và npm run db:generate. npm run db:status kiểm tra trạng thái. Không reset, db push hoặc db pull cloud. db:dev chỉ dùng với DB phát triển riêng.

Ngày 14/12/2026, Supabase PostgreSQL đã áp dụng đủ 16 migration trong `apps/server/prisma/migrations`, bao gồm cờ tướng, các chỉ mục quản trị và kiểu dữ liệu `MatchStake.game`. Xem [kết quả đối chiếu và các nâng cấp](docs/AUDIT_2026-12-14.md#triển-khai-supabase-ngày-14122026). Bộ kiểm thử hồi quy dùng SQLite và Prisma Client riêng.

## Kiểm thử

| Lệnh | Kiểm tra |
|---|---|
| npm test | Unit/API/socket/security/MCP và engine thật, DB SQLite riêng; cài các engine trước |
| npm run test:e2e | Playwright chạy hai nhóm local riêng cho nền tảng và tương tác, bao gồm 4 game, quản trị, ví, hồ sơ, kết bạn, replay và responsive/a11y |
| npx tsc -p e2e | Kiểm tra kiểu của bộ Playwright, bao gồm các đường dẫn `/src/` của Vite |
| npm run test:load:local | Đo độ trễ Socket.IO trên máy cục bộ với SQLite tạm, lưu số liệu trong `.cache/realtime-load/` |
| npm run lint | ESLint |
| npm run build | TypeScript + build backend/frontend; copy dữ liệu từ vào apps/server/dist |
| npm audit --audit-level=moderate | Dependency audit |
| npm run services:check | PostgreSQL SELECT 1 và Redis TLS PING, không in credentials |
| npm run smoke:cloud | Account/socket/chat/reaction/Chess/PGN/Elo với dữ liệu cloud riêng rồi dọn chính dữ liệu đó |

Trên máy này browser Playwright nằm trong dự án. Chạy E2E bằng PowerShell:

```powershell
. .\scripts\local-env.ps1
$env:LOCAL_TEST_DATABASE = '1'
npm.cmd exec -- playwright install chromium
npm.cmd run test:e2e
```

## Quản trị

Để tạo tài khoản admin từ môi trường, cấu hình trong `apps/server/.env`:

```dotenv
ADMIN_USERNAME="admin"
ADMIN_PASSWORD="thay-bang-mat-khau-rieng-it-nhat-10-ky-tu"
ADMIN_DISPLAY_NAME="Quản trị viên"
ADMIN_EMAIL=""
```

Server tự tạo hoặc đồng bộ tài khoản có quyền `ADMIN` trước khi nhận kết nối. Có thể chạy ngay bằng `npm run admin:bootstrap -w server`. Email không bắt buộc; đăng nhập bằng username. Mật khẩu được băm bằng bcrypt. Khởi động lại với cùng cấu hình không tạo bản ghi trùng; khi đổi mật khẩu trong `.env`, các phiên cũ của tài khoản bị thu hồi. Để trống username và password sẽ tắt bootstrap. Không đưa `.env` chứa mật khẩu thật lên Git.

Để cấp quyền cho một tài khoản đã đăng ký qua giao diện, người có quyền trên máy vẫn có thể chạy:

```powershell
npm run admin -w server -- username ADMIN
# Hoặc MODERATOR / PLAYER
```

Không có tài khoản admin mặc định khi chưa cấu hình môi trường và không có API cho client tự cấp role. Moderator review report/ẩn chat/ban, admin quản lý thêm season/game/word pack. Việc bootstrap và đổi quyền đều có audit, không ghi mật khẩu vào log.

## Build và vận hành

npm run build sinh apps/client/dist và apps/server/dist. Backend chạy npm start -w server; frontend dist được phục vụ static, reverse proxy /api và /socket.io cùng origin tới backend. Cấu hình HTTPS, NODE_ENV=production, ALLOWED_ORIGINS và HOST phù hợp khi deploy.

Bản hiện hành chạy một Node backend; queue matchmaking và game state đang xử lý nằm trong RAM, có snapshot PostgreSQL. Casual khôi phục sau restart với thời gian thực; Ranked đang dở bị hủy khi restart, không Elo. Giữ chỗ reconnect 60 giây, phòng chờ/đã xong dọn sau 30 phút không hoạt động. Chess dùng Stockfish, Xiangqi dùng Pikafish/AB-JChess; nhãn Elo sức mạnh bot chưa được hiệu chỉnh bằng tập đấu lớn. Chưa kiểm chứng nhiều instance hoặc tải production; chưa có dịch vụ email/OAuth/upload/Sentry.

Các tài liệu Lab/MVP cũ trong docs vẫn được giữ để tham khảo lịch sử. Phạm vi sản phẩm hiện hành theo hai kế hoạch và IMPLEMENTATION_STATUS.md ở trên.

