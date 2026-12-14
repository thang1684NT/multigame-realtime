# Multigame Realtime

Nền tảng chơi board game trực tuyến thời gian thực gồm **Cờ vua, Cờ tướng, Caro và Vẽ đoán chữ**, kèm phòng chơi, chat, bạn bè, xếp hạng Elo và bộ công cụ quản trị.

![Trang chủ Multigame](artifacts/xiangqi-home-card/home-dark-1366x768.png)

## Giới thiệu

Multigame là một monorepo full-stack cho phép người chơi tạo phòng riêng hoặc vào phòng công khai, chơi với bạn bè, khán giả hoặc bot. Trạng thái ván được xử lý phía server, đồng bộ qua Socket.IO và lưu lại để xem lịch sử, phát lại và tính Elo.

Dự án đã hoàn thiện phạm vi **P0–P2**; các hạng mục P3 như giải đấu, đội nhóm, voice, PWA, phân tích ván và bot Pictionary vẫn nằm trong roadmap.

## Tính năng chính

- **Năm trò chơi**: Cờ vua, Cờ tướng (cờ ngửa/cờ úp), Caro 15×15, Vẽ đoán chữ 3–8 người và MỘT! (UNO) 2–6 người.
- **Phòng thời gian thực**: phòng công khai/riêng tư, vào bằng mã 6 ký tự hoặc mật khẩu, sẵn sàng, khóa phòng, chế độ khán giả.
- **Tài khoản**: khách chơi nhanh hoặc đăng ký/đăng nhập bằng username/email; hồ sơ, avatar, đổi tên có cooldown và quản lý phiên.
- **Chat và reconnect**: chat lưu bền vững, phân quyền theo phòng, giữ chỗ kết nối lại 60 giây và khôi phục trạng thái ván.
- **Xếp hạng**: Elo theo game/thể thức, mùa giải, leaderboard, chuỗi trận phân hạng và bot ghép sau thời gian chờ.
- **Lịch sử và phát lại**: lọc kết quả, xem nước đi, tua và phát lại ván đấu.
- **Hành trình người chơi**: XP, cấp độ, chuỗi ngày hoạt động và nhiệm vụ hằng ngày nhận Xu.
- **Xã hội**: bạn bè, lời mời, chặn người chơi, party giữ nhóm cùng trận và thông báo.
- **Bot**: Caro ba mức độ, Stockfish cho Cờ vua, Pikafish/AB-JChess cho Cờ tướng, BasicStrategy cho MỘT!.
- **Quản trị**: dashboard, quản lý người dùng/vai trò/khóa tài khoản, phòng/trận, báo cáo, nhật ký, kháng cáo, ví, skin, mùa giải, bộ từ, thông báo và cấu hình hệ thống.
- **Giao diện**: React + Vite, hỗ trợ Dark/Light, responsive và các trạng thái tải/rỗng/lỗi.

## Công nghệ

| Thành phần | Công nghệ |
|---|---|
| Frontend | React, Vite, TypeScript, TanStack Query, Zustand, Socket.IO Client |
| Backend | Node.js, Express, TypeScript, Socket.IO |
| Dữ liệu | PostgreSQL (Supabase, schema `multigame`), Prisma |
| Cache và realtime phụ trợ | Redis TLS (Upstash) cho presence, rate limit và pub/sub |
| Hợp đồng dùng chung | `@multigame/contracts` (DTO, kiểu dữ liệu, Zod schema) |
| Kiểm thử | Vitest, Playwright, Testing Library |
| Engine cờ | Stockfish, Pikafish, AB-JChess |

## Cấu trúc dự án

```text
multigame-realtime/
├─ apps/
│  ├─ client/            Giao diện React + Vite
│  └─ server/            API Express, Socket.IO, Prisma và game engine
├─ packages/
│  └─ contracts/         Kiểu dữ liệu và schema dùng chung
├─ e2e/                  Kịch bản Playwright
├─ docs/                 Kế hoạch, kiến trúc, trạng thái và nghiệm thu
├─ scripts/              Thiết lập môi trường phát triển
└─ artifacts/            Ảnh kiểm chứng giao diện
```

## Bắt đầu nhanh

Yêu cầu **Node.js 24** và npm. Chạy tại thư mục gốc:

```powershell
. .\scripts\local-env.ps1
npm.cmd ci
# Máy mới: copy .env.example sang apps/server/.env rồi điền credentials riêng.
# Giữ nguyên apps/server/.env nếu đã có cấu hình.
npm run db:setup
npm run services:check
npm.cmd run bot:setup
npm.cmd run bot:setup:xiangqi
# Với PORT và ALLOWED_ORIGINS trong .env.example
$env:VITE_PORT = '5180'
$env:API_PROXY_TARGET = 'http://127.0.0.1:3100'
npm run dev
```

- Web theo cấu hình mẫu tại [http://127.0.0.1:5180](http://127.0.0.1:5180)
- API/Socket.IO theo cấu hình mẫu tại [http://127.0.0.1:3100](http://127.0.0.1:3100)

Nếu dùng cổng `3000` cho API và `5173` cho web, giữ cấu hình `PORT` và `ALLOWED_ORIGINS` tương ứng trong `apps/server/.env` và bỏ qua hai dòng đặt biến môi trường cho Vite.

Có thể vào nhanh bằng nickname, hoặc mở menu avatar để đăng ký/đăng nhập. Tạo phòng, chia sẻ mã 6 ký tự; chủ phòng mở **Cài đặt phòng** để đổi game, thời gian, chế độ, trạng thái sẵn sàng, khán giả và bot.

Các engine cờ được cài tự động trên Windows x64. Trên nền tảng khác, build engine từ upstream rồi cấu hình `STOCKFISH_PATH`, `PIKAFISH_PATH`, `ABJCHESS_PATH` và `ABJCHESS_EVAL_FILE`.

## Cấu hình

Secrets chỉ nằm trong `apps/server/.env` và đã được Git ignore. Frontend không nhận URL/mật khẩu PostgreSQL hoặc Redis.

Các nhóm biến chính:

- `DATABASE_URL`, `DIRECT_URL`: kết nối PostgreSQL; nên dùng transaction pooler cho runtime.
- `REDIS_URL`: Redis TLS cho presence/rate limit.
- `PORT`, `HOST`, `ALLOWED_ORIGINS`: cổng và origin được phép.
- `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_DISPLAY_NAME`, `ADMIN_EMAIL`: bootstrap tài khoản quản trị.

Xem mẫu đầy đủ trong `.env.example`.

## Các lệnh thường dùng

| Lệnh | Mục đích |
|---|---|
| `npm run dev` | Chạy client và server ở chế độ phát triển |
| `npm run build` | Build TypeScript backend/frontend và copy asset |
| `npm test` | Chạy Vitest cho server và client |
| `npm run test:e2e` | Chạy hai nhóm Playwright `platform` và `engagement` với API và SQLite riêng |
| `npx tsc -p e2e` | Kiểm tra kiểu cho bộ Playwright, bao gồm đường dẫn `/src/` của Vite |
| `npm run test:load:local` | Đo độ trễ Socket.IO với SQLite tạm và lưu số liệu trong `.cache/realtime-load/` |
| `npm audit --audit-level=moderate` | Kiểm tra các gói phụ thuộc |
| `npm run lint` | Kiểm tra ESLint |
| `npm run services:check` | Kiểm tra PostgreSQL và Redis, không in credentials |
| `npm run db:generate` | Sinh Prisma Client |
| `npm run db:status` | Kiểm tra trạng thái migration |
| `npm run db:diff -- <tên>` | Tạo migration SQL để review, không tự áp dụng |
| `npm run db:migrate` | Áp dụng migration đã review |
| `npm run bot:setup` | Cài Stockfish cho Cờ vua |
| `npm run bot:setup:xiangqi` | Cài Pikafish và AB-JChess |
| `npm run smoke:cloud` | Smoke test account/socket/chat/Chess/Elo trên dữ liệu cloud riêng rồi dọn dữ liệu |

### Database Code First

Sửa `apps/server/prisma/schema.prisma`, chạy `npm run db:diff -- ten_thay_doi` để tạo migration, review SQL rồi mới `npm run db:migrate` và `npm run db:generate`. Luôn kiểm tra `npm run db:status` trước khi migrate. Không dùng `db push`, `db pull` hoặc reset trên dữ liệu cloud.

Ngày 14/12/2026, Supabase PostgreSQL đã áp dụng đủ 16 migration trong `apps/server/prisma/migrations`, bao gồm cờ tướng, các chỉ mục quản trị và kiểu dữ liệu `MatchStake.game`. Xem [kết quả đối chiếu và các nâng cấp](docs/AUDIT_2026-12-14.md#triển-khai-supabase-ngày-14122026). Bộ kiểm thử hồi quy dùng SQLite và Prisma Client riêng. Các migration SQLite cũ được giữ ở `legacy-sqlite-migrations` để tham khảo.

## Kiểm thử

```powershell
. .\scripts\local-env.ps1
$env:LOCAL_TEST_DATABASE = '1'
npm.cmd test
npm.cmd exec -- playwright install chromium
npm.cmd run test:e2e
```

Bộ test gồm unit/API/socket/security, MCP, engine cờ thật và các luồng E2E cho cả bốn trò chơi, quản trị, ví, hồ sơ, kết bạn, replay, khôi phục kết nối và responsive/a11y. Kết quả và giới hạn kiểm chứng được ghi tại [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md).

## Quản trị

Tạo tài khoản admin từ môi trường trong `apps/server/.env`:

```dotenv
ADMIN_USERNAME="admin"
ADMIN_PASSWORD="thay-bang-mat-khau-rieng-it-nhat-10-ky-tu"
ADMIN_DISPLAY_NAME="Quản trị viên"
ADMIN_EMAIL=""
```

Server tự tạo hoặc đồng bộ tài khoản `ADMIN` trước khi nhận kết nối. Có thể chạy ngay bằng `npm run admin:bootstrap -w server`. Để trống username và password sẽ tắt bootstrap; đổi mật khẩu trong `.env` sẽ thu hồi các phiên cũ.

Cấp quyền cho tài khoản đã đăng ký:

```powershell
npm run admin -w server -- username ADMIN
# Hoặc MODERATOR / PLAYER
```

Không có tài khoản admin mặc định khi chưa cấu hình môi trường và không có API cho client tự cấp role. Mọi thay đổi quyền và thao tác quản trị đều có audit.

## Triển khai

`npm run build` sinh `apps/client/dist` và `apps/server/dist`. Chạy backend bằng `npm start -w server`; frontend dist được phục vụ static, reverse proxy `/api` và `/socket.io` cùng origin tới backend. Cấu hình HTTPS, `NODE_ENV=production`, `ALLOWED_ORIGINS` và `HOST` phù hợp khi deploy.

Bản hiện hành chạy một Node backend; queue matchmaking và trạng thái ván đang xử lý nằm trong RAM, có snapshot PostgreSQL. Casual khôi phục sau restart theo thời gian thực; Ranked đang dở bị hủy khi restart và không tính Elo. Giữ chỗ reconnect 60 giây; phòng chờ/đã xong được dọn sau 30 phút không hoạt động.

## Tài liệu

- [Kế hoạch role/chức năng](docs/ROLE_FUNCTION_PLAN.md)
- [Kế hoạch kỹ thuật và API](docs/TECHNICAL_PLAN.md)
- [Kiến trúc hiện hành](docs/ARCHITECTURE.md)
- [Audit, tính năng mới và kiểm thử ngày 14/12/2026](docs/AUDIT_2026-12-14.md)
- [Task FE làm lại theo mẫu Dark/Light, gate 95%](docs/FE_REDESIGN_TASKS.md)
- [Audit và task BE phòng/bạn bè/lời mời](docs/BE_ROOM_SOCIAL_TASKS.md)
- [Trạng thái UI và ảnh kiểm chứng](docs/UI_UPDATE_STATUS.md)
- [Trạng thái triển khai và kết quả kiểm thử](docs/IMPLEMENTATION_STATUS.md)
- [Task hệ thống quản trị](docs/ADMIN_DASHBOARD_TASKS.md)
- [Cờ tướng: luật, privacy, Elo, engine và migration](docs/XIANGQI.md)
- [MỘT! (UNO): luật, rank, skin Neon Party và bot](docs/UNO.md)
- [Quy trình hiệu chỉnh sức mạnh bot cờ tướng](docs/XIANGQI_CALIBRATION.md)
- [Task nâng cấp hệ thống và UI](docs/NEXT_UPDATE_TASKS.md)
- [Kế hoạch ví xu PayOS và shop skin](docs/PAYOS_WALLET_SKIN_BUNDLES_PLAN.md)
- [Prisma schema](apps/server/prisma/schema.prisma)

## Phạm vi và giới hạn

P3 chưa triển khai: tournament, team mode, voice, PWA/mobile, phân tích ván, bot Pictionary và economy/cosmetic nâng cao.

Một số giới hạn đã biết:

- Chưa kiểm chứng nhiều backend instance hoặc tải production.
- Elo của bot chưa được hiệu chỉnh bằng tập đấu lớn.
- Chưa có dịch vụ email/OAuth/upload/Sentry.
- Chưa hỗ trợ chính thức Linux/macOS cho script cài engine tự động.

Các tài liệu Lab/MVP cũ trong `docs/` được giữ để tham khảo lịch sử.
