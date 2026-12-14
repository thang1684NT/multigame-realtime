# Kiến trúc hiện hành

React/Vite TypeScript và Node/Express/Socket.IO chạy bằng npm workspaces. Hai ứng dụng nằm tại `apps/client` và `apps/server`; DTO và Zod contract dùng chung nằm ở `packages/contracts`. Không dùng Next.js, MongoDB hoặc Supabase Auth.

## Client

| Đường dẫn | Trách nhiệm |
|---|---|
| `src/app/providers` | Theme, QueryClient, session/socket và các provider gốc |
| `src/app/router` | URL, lazy routes và kiểm tra phiên/role |
| `src/app/layouts` | Main, Auth và Game layouts |
| `src/features/*` | Auth, lobby, room, chat, friendship, notification, profile, leaderboard, history và admin |
| `src/games` | Registry bốn game và UI riêng của Caro/Chess/Pictionary/Xiangqi |
| `src/components` | UI primitives, component chung, loading/error/empty/toast |
| `src/lib` | Axios, Socket.IO client, QueryClient |
| `src/stores` | Store gốc kết hợp slice auth/room và trạng thái kết nối; feedback store |
| `src/styles` | Semantic tokens Dark/Light, layout, board, motion |
| `tests` | Test frontend nằm ngoài mã production |

Provider giữ socket qua các lần chuyển trang và đổi theme. React Query giữ dữ liệu API; room/game state đến từ server. Feature có public entry `index.ts`; auth/room slice được ghép vào store gốc để có một nguồn dữ liệu session và room. Chess có store UI cho trạng thái gửi lệnh/lỗi, hook tính legal moves/capture từ FEN/PGN và component SVG riêng.

UNO (hiển thị là MỘT!, 2–6 người) đã đăng ký thành game chơi được ở cả client và server registry; Quiz vẫn là vị trí mở rộng chưa triển khai. Chi tiết MỘT! xem `docs/UNO.md`. Pictionary hiện có vẫn được giữ.

## Server

| Đường dẫn | Trách nhiệm |
|---|---|
| `src/main.ts` | Khởi tạo dịch vụ, listen và shutdown |
| `src/app.ts` | Express composition, middleware và error handling |
| `src/config` | Environment, database, Redis, Socket.IO và CORS |
| `src/modules` | HTTP routes → controllers → application services → repositories |
| `src/realtime` | Socket server/registry, auth và packet middleware, gateways, event schemas, snapshot/presence adapters |
| `src/game-engines` | Contracts, registry, luật/validator/engine game độc lập với HTTP |
| `src/infrastructure` | Database client, cache, logger, messaging và storage boundary |
| `src/shared` | Public errors, request/response interfaces và HTTP adapters |
| `src/jobs` | Clock, bot, timeout/disconnect, cleanup và snapshot tick |
| `src/tests` | API/socket, security và engine tests |
| `prisma` | PostgreSQL schema, migrations Code First và seed catalog |

Module phòng có DTO create/join/update/response, entity, mapper, validator, constants, exceptions, controller, repository/interface, service/interface và module composition. Mẫu phòng CRUD lưu DB qua `RoomRepository`; phòng đang chơi được quản lý bởi room service và snapshot adapter. Auth, party và invitation có repository riêng. Realtime registry điều phối gateway rooms/chat/games/matchmaking; persistence và tick đã được tách khỏi registry.

Một số application service của kết quả/Elo và gateway vẫn phối hợp transaction Prisma trực tiếp. Đây là phần còn cần hoàn thiện nếu nghiệm thu yêu cầu tách mọi truy cập persistence sau interface; không đánh dấu toàn bộ kiến trúc đã đạt 100% chỉ dựa trên việc đổi cây thư mục.

Xiangqi có rules core chung client/server tại `packages/xiangqi-rules`, engine authoritative và vault bí mật trong server. Hai biến thể OPEN/HIDDEN dùng Elo độc lập; Pikafish/AB-JChess chạy trong các process UCI có giới hạn. Snapshot nội bộ chứa vault, serializer theo người xem và replay công khai không chứa danh tính quân úp chưa được phép biết. Xem [XIANGQI.md](XIANGQI.md).

## Quy tắc thay đổi

- Luật/lượt/quyền/thời hạn do server quyết định. Caro/Chess có tổng thời gian ván và giới hạn mỗi lượt riêng; mặc định 30 giây/lượt.
- Xiangqi Ranked cố định 20+0 và 60 giây/nước, hết một đồng hồ là thua. Cờ ngửa/cờ úp cùng thang bậc nhưng không chia sẻ điểm.
- Khi chơi lại, mọi người xác nhận sẵn sàng; server lưu ván cũ trước khi tự tạo ván mới. Không cần host bấm thêm lần nữa.
- Prisma PostgreSQL Code First là nguồn schema. Migration qua wrapper; không reset/db push/db pull cloud. Schema cloud là `multigame`.
- Test server/E2E dùng SQLite riêng, không chạy regression suite trên dữ liệu cloud.
- Secrets ở `apps/server/.env`; client nhận API/session cookie, không nhận database hoặc Redis credentials.
- Một backend; Ranked đang dở bị ABORTED khi restart và không thay đổi Elo. Chưa nghiệm thu multi-instance/load testing.
