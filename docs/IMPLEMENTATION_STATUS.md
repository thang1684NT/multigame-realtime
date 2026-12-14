# Trạng thái triển khai P0–P2

## Cập nhật ngày 14/12/2026

Supabase PostgreSQL đã áp dụng đủ 16 migration trong schema `multigame`. Prisma kiểm tra lại và không phát hiện chênh lệch cấu trúc. API Express, Socket.IO và giao diện Vite đã chạy trên máy phát triển với Supabase và Redis TLS. Các mục bên dưới ghi nhận kết quả tại thời điểm của từng đợt trước.

Đợt này bổ sung nhiệm vụ hằng ngày, XP, lịch hoạt động, lọc lịch sử, điều khiển replay và thông báo hàng loạt. Các sửa lỗi gồm hoàn Xu khi rời phòng chờ, giữ trạng thái khi đổi trò chơi, xử lý lỗi phiên và hiển thị thanh công cụ trên điện thoại. Xem [báo cáo thay đổi và kiểm chứng](AUDIT_2026-12-14.md).

## Ví xu PayOS và bộ skin theo game (13/12/2026)

Triển khai theo [PAYOS_WALLET_SKIN_BUNDLES_PLAN.md](PAYOS_WALLET_SKIN_BUNDLES_PLAN.md):

| Hạng mục | Trạng thái | Chi tiết |
|---|---|---|
| Gói nạp | Hoàn thành (mock chạy được, thật chờ khóa) | 6 gói cố định 10.000đ=80 xu … 500.000đ=4.000 xu; `TopupPackage` seed + migration; client chỉ gửi `packageId`+`requestId` |
| Đơn nạp + PayOS | Hoàn thành | `modules/payments`: SDK `@payos/node` (tạo/tra cứu/hủy link, `webhooks.verify`), mock gateway khi thiếu khóa ở môi trường không phải production; order lưu snapshot giá/xu, `orderCode` BigInt unique, idempotency `(accountId, requestId)` |
| Cộng xu một lần | Hoàn thành | `settleTopup` dùng chung webhook/đối soát: unique `WalletTransaction.topupOrderId` + `payos:topup:<id>`; worker đối soát mỗi phút trong `main.ts`; sai tiền/chữ ký → không cộng (REVIEW_REQUIRED/401) |
| Bộ skin | Hoàn thành | `SkinBundle/SkinBundleItem/OwnedBundle/BundlePurchase`; Sakura (CHESS, 400 xu) và Thủy Mặc (XIANGQI, 400 xu) seed từ skin sẵn có, thành phần set `sellIndividually=false`; báo giá hoàn thiện `ceil(giá × thiếu/tổng)`; mua nguyên tử một lần trừ xu |
| Trang bị theo game | Hoàn thành | `EquippedSkin.game`, unique `(accountId, game, category)`; equip bundle cả bộ; legacy rows suy ra game từ category; cờ tướng nhận loadout XIANGQI riêng |
| Chuyển dữ liệu cũ | Hoàn thành | Backfill idempotent `OwnedBundle(source=LEGACY)` cho người đủ 7 phần khi xem shop/kho; người có một phần giữ đồ cũ và mua hoàn thiện với giá giảm |
| Giao diện | Hoàn thành | `/wallet` (gói nạp, QR/link, polling trạng thái, lịch sử đơn + biến động xu), `/shop?game=CHESS\|XIANGQI` bán theo bộ, kho đồ lọc theo game + “Trang bị cả bộ”, admin `/admin/topups` (đối soát, bật/tắt gói). Panel chi tiết bộ theo mẫu sản phẩm: ảnh bìa + chip độ hiếm/game, “Bộ này gồm” dạng lưới icon, panel giá (giá gốc gạch ngang khi hoàn thiện bộ, số dư sau mua), nút mua lớn và hàng lợi ích; preview cờ tướng dùng cùng khuôn stage với cờ vua (caption, thẻ người chơi hai bên bàn, nút thử hiệu ứng ở dưới) và đã chụp kiểm tra desktop 1440px + mobile 390px tại `artifacts/shop-{xiangqi,chess}-new*.png` |
| Admin API | Hoàn thành | CRUD gói nạp/bộ (đổi giá → tăng version + audit), tặng bộ `POST /admin/bundles/:id/grant`, đối soát đơn; moderator không cấp xu/tặng bộ được (403 ở service) |

Kiểm chứng: server test mới `payos-bundles.test.ts` + `cosmetics-loadout` + `admin-management` đạt 23/23 (gồm: gói đúng bảng, webhook sai chữ ký/sai tiền không cộng, webhook lặp chỉ cộng 80 xu một lần, mua bộ thiếu xu không cấp đồ, hoàn thiện 4/7 phần trả 172 xu, mua lại không trừ thêm, trang bị CHESS không đụng XIANGQI, backfill legacy miễn phí). Full server: 235/237 đạt, 2 lỗi `xiangqi-room-config` có từ trước (đã ghi trong mục kiểm chứng đồng hồ 12/12). Full client: 84/86 đạt, 2 lỗi có từ trước (`game-hub`, `xiangqi-effects` — đã kiểm chứng còn lỗi trên baseline khi stash thay đổi). Lint + production build đạt; `npm audit` 0 lỗ hổng.

Giới hạn: **chưa có khóa PayOS thật trong môi trường này** nên luồng tiền thật chưa kiểm chứng end-to-end (theo tài liệu PayOS không có sandbox riêng). Migration `20261212120000_payos_wallet_bundles` **đã deploy lên Supabase thật** ngày 13/12/2026 bằng `npm run db:setup` (11 migrations, schema up to date; PostgreSQL connected, Redis TLS PONG) và server đã chạy trên DB thật: seed tạo gói nạp + 2 bundle, `/api/payments/packages` và `/api/cosmetics/bundles` trả dữ liệu thật. Còn cần cấu hình `PAYOS_CLIENT_ID/API_KEY/CHECKSUM_KEY` và URL webhook HTTPS công khai để nạp tiền thật. Mock chỉ chạy ngoài production và endpoint `/simulate` tự tắt khi dùng gateway thật. Chưa chạy Playwright cho trang ví/shop mới. Phòng ảo hệ thống (Casual, tắt mặc định qua `VIRTUAL_ROOMS_PER_GAME`, bot-vs-bot qua `VIRTUAL_BOT_ROOMS_PER_GAME`) đã có vòng đời 60–120 phút, persona tên/Elo ổn định theo phòng, bot chần chừ sẵn sàng và đi nước chậm ngẫu nhiên; thẻ phòng ở lobby hiển thị tên kỳ thủ + chip Elo + trạng thái trực tiếp. Lưu ý seed bundle cũ có thể race khi nhiều tiến trình cùng khởi động — đã chuyển sang upsert và chỉ chạy một tiến trình server.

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
| P0 Pictionary | Hoàn thành | 3–8 người, canvas batching, private secret, guess tiếng Việt/điểm tốc độ/hint, báo "gần đúng", hoàn tác, chọn 1 trong 3 từ, 1–3 lượt vẽ mỗi người, vào giữa ván (casual), sang vòng khi mọi người đoán đúng, nghỉ 5 giây giữa vòng, xếp hạng cuối ván, xem lại tranh, chơi lại với người đã sẵn sàng, tự bỏ lượt người vẽ sau 20 giây không đặt bút (8 giây nếu mất kết nối), 370 từ chia 3 mức, 10 màu và tô vùng, bố cục điện thoại cầm ngang; nét vẽ chỉ gửi một lô mỗi lúc để không dồn trễ khi database chậm |
| P0 chat/reconnect | Hoàn thành | Chat commit trước ack, idempotency, history cursor/quyền phòng; grace 60s, account identity và room/state snapshot |
| P1 account | Hoàn thành | Register/login/logout, mật khẩu băm, revoke socket/session, profile/avatar URL/settings, cooldown đổi tên, role server |
| P1 Chess | Hoàn thành | Legal move/castling/en passant/promotion, checkmate/draw, clock/increment, resign/offer draw, rematch/PGN |
| Xiangqi OPEN/HIDDEN | Hoàn thành local | Luật cờ ngửa/cờ úp, bàn Hoàng Mộc chính diện/mở rộng, bốc màu mỗi ván, popup kết quả/chơi lại, hiệu ứng ăn quân/chiếu hết, font local, privacy/reconnect/replay, Pikafish/AB-JChess, Casual/AI/Ranked, hai bộ Elo và chín bậc; sức mạnh bot dùng native UCI_Elo khi engine quảng cáo hỗ trợ, nếu không chọn nước theo mức mất win-rate từ MultiPV (bỏ phá cờ ngẫu nhiên mù), chưa calibration bằng tập đấu lớn |
| P1 kết quả/rank/replay | Hoàn thành | Match/action/result persistence, stats/Elo transaction một lần; Caro/Chess replay theo move, Pictionary canvas/kết quả vòng cuối |
| MỘT! (UNO) 2–6 người | Hoàn thành local | Engine server-authoritative, phòng casual 2–6 + bot (port BasicStrategy), ranked cố định 4 người với 8 bậc Tân Thủ→Vô Song (điểm khởi tạo 400), skin Mặc định/Neon Party qua cosmetics, Xu ở casual 2 người; xem `docs/UNO.md`. Chưa deploy migration cloud |
| P1 social/moderation | Hoàn thành | Bạn bè/accept/block/invite, spectator, reaction, host mute, client hide, report, moderator hide/ban, admin catalog/words/audit |
| P2 bot | Hoàn thành | Caro easy/medium/hard; Chess Stockfish 19 với Elo luyện tập 500–3000 và bot do hệ thống ghép Ranked sau 30 giây |
| P2 rank/mùa/thành tích | Hoàn thành | Caro/Pictionary giữ leaderboard 3 Ranked; Chess có Elo/mùa độc lập Blitz/Rapid/Long, 10 trận phân hạng, 8 huy hiệu và bảng mốc Elo |
| P2 party/matchmaking | Hoàn thành | Party create/join/leave, giữ nhóm cùng trận, Casual/Ranked, chặn account trùng/guest Ranked/người block nhau |
| P2 contract/anti-cheat | Hoàn thành | GameDefinition, shared DTO/Zod, luật/quyền/lượt server, rate limit Redis, action ID cache và bảo vệ Ranked |
| P3 | Roadmap | Chưa triển khai tournament/team/voice/PWA/analysis/bot Pictionary/economy-cosmetic |

## Đồng hồ đấu thường Chess/Xiangqi ngày 12/12/2026

Triển khai trên `development`: cả hai game dùng năm lựa chọn Siêu chớp 2+1, Cờ chớp 5+2, Cờ nhanh 20+0, Cờ tiêu chuẩn 60+30 và Tùy chỉnh. Mặc định 20 phút/người, không cộng giờ, tối đa 60 giây/nước; hết giới hạn nước xử thua. Ba preset còn lại không giới hạn mỗi nước. Tùy chỉnh mặc định tắt giới hạn, hỗ trợ 0,5–90 phút, cộng 0–60 giây và giới hạn 0 hoặc 10–300 giây. Ô giới hạn chỉ xuất hiện trong Tùy chỉnh. Tạo phòng, cài đặt phòng, ghép trận và chơi AI dùng cùng cấu hình; Casual không tính Elo. Chess Ranked Long 20+0 có giới hạn 60 giây/nước, Blitz/Rapid giữ đồng hồ riêng không giới hạn nước.

| Kiểm tra | Kết quả |
|---|---|
| Test client liên quan | PASS: 15/15, gồm 11 ca mới về preset/queue/tạo phòng/validation/form và 4 ca danh sách phòng |
| Test server sau rà soát cuối | PASS: 41/41 ca đồng hồ, socket và lượt/rematch; kiểm tra hết tổng giờ, hết giờ nước, cộng giờ, không tạo deadline khi tắt giới hạn, ghép khác đồng hồ riêng, không ghi Elo và đổi game/Caro |
| Full client | 58/59 PASS; một lỗi có trước thay đổi tại `game-hub.test.tsx`, assertion cũ không chấp nhận trường `clock` mà UI đã gửi |
| Full server trước khi thêm năm ca mặc định/đổi game cuối | 163/165 PASS; hai lỗi có trước thay đổi trong `xiangqi-room-config.unit.test.ts`: cố định tên bot cũ và yêu cầu đổi phòng Chess sang Ranked hiện bị cấm |
| Lint và production build | PASS: ESLint, TypeScript server/client, Vite |
| Playwright đồng hồ | PASS: 6/6 ca, gồm hai sảnh/tạo và lưu phòng; AI 20+0 và 2+1 của cả hai game nhận nước trả lời, reload giữ đồng hồ và đầu hàng không có delta Elo |
| Responsive | Sảnh hai game ở 1440px/375px, sáng/tối; tùy chỉnh, dialog phòng và phòng AI 375px không tràn ngang, không lỗi JavaScript |

Test server dùng SQLite riêng; E2E dùng `LOCAL_TEST_DATABASE=1`, hai cổng local 3011/5181 và Chrome đã cài qua `PLAYWRIGHT_CHANNEL=chrome`. Chưa chạy lại toàn bộ E2E của mọi game. Ba assertion lỗi cũ giữ nguyên; không sửa hay skip để làm suite đạt. Ván Chess được tạo mới dùng timeout xử thua; snapshot/caller engine cũ không có policy này giữ hành vi chuyển lượt cũ. E2E bắt cả lỗi JavaScript và console; chỉ loại request 404 `/favicon.ico` có sẵn vì ứng dụng chưa khai báo favicon.

Regression: `apps/client/tests/casual-clock-presets.test.tsx`, `apps/server/src/tests/unit/board-clock-presets.unit.test.ts`, `apps/server/src/tests/board-clocks.test.ts`, `e2e/casual-clocks.spec.ts`. Ảnh local: `artifacts/{chess,xiangqi}-casual-clocks-{1440,375}-{dark,light}.png`.

## Kiểm chứng Xiangqi ngày 12/12/2026

Chi tiết luật, engine, privacy, vận hành và thay đổi so với kế hoạch vendoring: [XIANGQI.md](XIANGQI.md). Quy trình hiệu chỉnh có thể đối chiếu lại: [XIANGQI_CALIBRATION.md](XIANGQI_CALIBRATION.md). Bộ cài và CI dùng Windows x64; Linux/macOS cần binary tự build và đường dẫn cấu hình, chưa kiểm chứng trong lần này.

| Kiểm tra | Kết quả |
|---|---|
| Full `npm test` | PASS: server 123 test / 31 file; client 33 test / 14 file |
| Quản trị sau review cuối | PASS: 1 test mới bật/tắt Xiangqi cùng bốn game, role và audit; chạy lại 9 regression quản trị đều đạt. Tổng 157 test khác nhau đã đạt; full suite chưa chạy lại sau bổ sung này |
| ESLint và production build | PASS: lint, TypeScript server/client, Vite |
| Dependency audit | PASS: `npm audit --workspaces --audit-level=high`, 0 vulnerabilities |
| Official engines | PASS: Pikafish/AB-JChess mỗi engine chơi bốn nước hợp lệ; HIDDEN có capture pool sau bắt quân úp |
| Bộ cài engine | PASS: cài lại từ archive đã ghim, SHA-256 đúng, binary/NNUE/license/notices/metadata giữ trong worktree trên D |
| Prisma PostgreSQL | PASS schema validation bằng URL local giả, không kết nối DB; migration thêm enum/bảng/cột/index đã review; chưa áp dụng hoặc thử migration trên PostgreSQL |
| Full Playwright trước redesign | 10/12 PASS; cả 4 ca Xiangqi đạt ở UI lúc đó |
| Playwright Xiangqi sau review lifecycle, trước redesign | 4/4 PASS: HIDDEN privacy/reconnect/spectator/replay; OPEN AI; HIDDEN AI; Ranked fallback/rating/results/profile |
| Responsive/visual trước redesign | Desktop và 375px, hai theme, Hoàng Mộc/Thanh Ngọc, xoay/reduced motion, không cuộn ngang, không lỗi JavaScript trong ca Xiangqi; ảnh này không đại diện UI mới |
| OPEN rules reference | 4.607 thế / 173.557 nước so với `xiangqi.js`, không mismatch; perft depth 1–4 = 44 / 1.920 / 79.666 / 3.290.240 |

Tests dùng SQLite riêng, `LOCAL_TEST_DATABASE=1` cho E2E, không Supabase/Redis cloud. Full unit suite cuối chạy với `STOCKFISH_PATH` tới engine đã có trên D. Một lần chạy trước thiếu biến này thất bại ở Stockfish và các ca Chess phụ thuộc; đã chạy lại toàn bộ và đạt số test ở bảng trên. Sau bổ sung quản trị đã chạy test mới, regression quản trị, lint và build; không chạy trùng full suite.

Các regression mới kiểm chứng: phục hồi vault/capture riêng qua restart backend và reconnect; replay/finalState/actions không chứa danh tính úp; rematch tạo lại 30 quân úp và đồng hồ; rời phòng/disconnect xử thua, điểm chốt một lần; restart hủy Ranked đang dở không Elo; variant tách biệt, đồng hồ cố định; trùng tên account vẫn ghép được; hủy khi block-check DB đang chờ không tạo phòng; move/draw flood bị giới hạn khi không có Redis; mass assignment danh tính bị từ chối; bot gần Elo chỉ ghép sau 30 giây và không chơi trùng trận. Bộ lọc phòng/trận/dashboard và danh mục game trong UI quản trị có Xiangqi; API danh mục nhận cả bốn game, moderator không được thay đổi và thao tác thành công có audit.

Hai E2E cờ vua còn thất bại: `e2e/chess-ui.spec.ts:21` yêu cầu bàn rộng >580px nhưng đo được 468px; `e2e/platform-flow.spec.ts:41` yêu cầu heading “Hẹn gỡ ván sau!” còn UI dùng “Bạn đã thua ván này”. Các file test và CSS sizing cờ vua/skin/board-experience được giữ nguyên so với `development`; không sửa assertion hoặc thêm skip để đạt test. Chưa chạy cả hai ca độc lập trên baseline nên chưa kết luận cả hai lỗi đã có trên baseline. Báo cáo full run này là 10/12, không coi toàn bộ E2E đã đạt.

Ảnh Xiangqi trước redesign: `artifacts/xiangqi-hidden-desktop-dark.png`, `artifacts/xiangqi-hidden-desktop-light.png`, `artifacts/xiangqi-hidden-375-dark.png`, `artifacts/xiangqi-hidden-375-light.png`, `artifacts/xiangqi-ai-open-375.png`, `artifacts/xiangqi-ai-hidden-375.png`. Report/trace của Playwright được ghi lại theo từng lần chạy trong các thư mục local đã ignore; lần Xiangqi chạy lại có thể thay report của full run.

### Giao diện Cờ Tướng sau redesign ngày 12/12/2026

- Homepage giữ palette hệ thống, bốn game theo lưới cân đối; theme Cờ Tướng chỉ scope sảnh/phòng/dialog tại route Cờ Tướng. Hai ảnh courtyard tối/sáng của người dùng làm background, thẻ dùng gỗ trầm/giấy ngà/đồng cổ và CTA đỏ son. Cỡ chữ UI dùng token chung, font Cờ Tướng hiện đóng gói local Noto Sans/Noto Sans SC như phần nâng cấp bên dưới.
- Giải trí chia Đấu với người/Đấu với máy, danh sách phòng ở dưới. Xếp hạng có component/CSS riêng theo cấu trúc Chess; radio chọn Cờ ngửa/Cờ úp, giữ biến thể khi đổi tab bằng chuột/bàn phím. Tổ đội giữ create/join/queue.
- Chín rank dùng bộ icon người dùng cung cấp trong `icon-only`, bản WebP trong `public/artwork/xiangqi/ranks/`; biểu tượng phân hạng giữ riêng. Bảng hạng dùng lưới responsive. Bộ chọn bot hiển thị chín bậc thay số Elo; thẻ bot, danh sách thành viên, tỉ số và kết quả dùng nhãn `BOT · <bậc>`.
- Phòng và player card Cờ Tướng độc lập; bàn luôn chính diện 9×10, đảo tọa độ khi xoay, không transform nghiêng. Theo yêu cầu dùng layout Chess: desktop có thẻ mình/bàn/thẻ đối thủ và cột sidebar bên phải; quân đã ăn ở dưới thẻ tương ứng. Từ 1080px trở xuống, đối thủ trên/mình dưới. Giữ dữ liệu tài khoản, đồng hồ, legal/selected/last move/capture, nước đi/chat/người xem/hòa/đầu hàng/báo cáo/cài đặt/reconnect. Sidebar mobile giãn đủ chiều ngang.
- Header Cờ Tướng dùng nền trong suốt như Chess. Quân ngửa có mặt sáng, viền kép, bóng nhẹ và chữ SVG co theo mặt quân; quân úp để trống, chỉ dùng viền đỏ/đen. Kiểu quân đồng bộ ở bàn/replay/quân đã ăn/kỳ phổ/hình chọn biến thể; quân úp bị ăn vẫn che danh tính với đối thủ và khán giả. Hiện chỉ giữ Hoàng Mộc; sidebar giãn khi mở tùy chỉnh/hướng dẫn để controls không bị khuất trên laptop.

Kiểm chứng giao diện mới dùng Playwright trực tiếp qua các script local trong `.cache/qa`, API local với SQLite E2E, browser và ảnh trên D. Đã đạt lint, full server/client production build và 33/33 client test (14 file). Lượt visual gồm 18 tổ hợp ba tab × hai theme × 1366/768/375px, cộng Homepage và Chess: không tràn ngang, không có lỗi JavaScript. Kết quả có cấu trúc ở `artifacts/xiangqi-ui-review/visual-results.json`.

Lượt tương tác đã đạt OPEN AI và HIDDEN AI với bot Kỳ Vương, nhận nước trả lời thật từ hai engine, đổi skin, xoay chính diện, reload/reconnect và đầu hàng không xuất hiện delta Elo. Ván HIDDEN ba browser kiểm tra capture riêng tư, reload giữ danh tính cho người bắt, đối thủ/khán giả thấy `?`, gửi/nhận chat, đồng thuận hòa và reduced motion. Phòng chơi được chụp cả hai theme ở 1366/768/375px, không tràn ngang. Evidence ở `artifacts/xiangqi-ui-review/interaction-results.json`; ảnh hiện hành trong cùng thư mục, gồm `casual-{dark,light}-{1366,768,375}.png`, `ranked-{dark,light}-{1366,768,375}.png` và `room-{open,hidden}-{dark,light}-*.png`.

Lượt Ranked đã đạt với tài khoản đăng ký local: điều hướng tab bằng bàn phím, radio Cờ úp, bot fallback, nhãn bậc bot, nước trả lời từ engine, sidebar 375px giãn đủ chiều ngang, hộp xác nhận dùng palette Cờ Tướng, delta Elo sau đầu hàng giữ nguyên khi reload, dữ liệu `/me` ghi đúng một ván HIDDEN, nút tìm trận mới và phân hạng riêng OPEN/HIDDEN. Tên bậc máy ưu tiên rating của hồ sơ để đồng bộ với huy hiệu trong Ranked; luyện tập vẫn dùng mức sức mạnh đã chọn. Kết quả ở `artifacts/xiangqi-ui-review/ranked-results.json`; ảnh có `ranked-room-hidden-dark-375.png`, `ranked-account-hidden-dark-375.png` và `confirm-xiangqi-dark-375.png`.

Lượt bố cục trận theo Chess đạt 32/32 tổ hợp, có ảnh/đo tọa độ riêng tại `artifacts/xiangqi-room-layout/`: OPEN/HIDDEN × hai theme × tám viewport 1366×768, 1366×900, 1920×1080, 1100×768, 1080×768, 1024×768, 768×1024, 375×812. Script `.cache/qa/xiangqi-room-layout-review.mjs` kiểm tra bàn 90 giao điểm, vị trí hai thẻ theo breakpoint, thứ tự thao tác trước chat, footer thẳng hàng với bàn, bàn chính diện, không cuộn ngang, điều hướng tab bằng bàn phím và kết quả hòa. Bố cục mặc định không cuộn dọc ở cả ba viewport desktop từ 1366px; không lỗi JavaScript. Các script Ranked và tương tác được chạy lại với bố cục mới; không sửa component hoặc CSS của Chess để thực hiện yêu cầu này.

Lượt chỉnh quân cờ trước nâng cấp trận đấu đạt 32/32 tổ hợp OPEN/HIDDEN × Hoàng Mộc/Thanh Ngọc × sáng/tối × 1366×768, 1920×1080, 768×1024, 375×812. Script `.cache/qa/xiangqi-piece-review.mjs` đo tỉ lệ/căn giữa chữ so với mặt quân, xác nhận 30 mặt úp không có chữ/SVG glyph và viền hai bên khác màu, không tràn ngang, bàn chính diện, đổi skin qua controls thật ở laptop, chọn bằng bàn phím, gợi ý nước, last move và kỳ phổ. Ván HIDDEN ba browser đạt lật quân sau nước đi, người bắt thấy danh tính, đối thủ/khán giả thấy mặt trống, reload giữ quyền xem và đồng thuận hòa. Không lỗi JavaScript; lint và client production build đạt. Ảnh/JSON/gallery tại `artifacts/xiangqi-pieces/`. Ký tự `?` trong evidence tương tác cũ ở trên là kiểu hiển thị trước lần chỉnh này; mặt úp hiện hành để trống.

Lượt thay icon rank bằng bộ `icon-only` của người dùng đã đạt: chín bậc ở bộ chọn bot, chín huy hiệu lớn, thứ tự/nhãn chín bậc trong bảng hạng và biểu tượng phân hạng riêng. Sáu tổ hợp hai theme × 1366×900, 768×1024, 375×812 không tràn ngang, ảnh 512×512 giữ alpha và tỉ lệ, không lỗi JavaScript; lint/client production build đạt. Huy hiệu lớn dùng fixture chỉ đọc cho response `/api/me` để xem từng bậc, không ghi điểm vào database. Ảnh/JSON ở `artifacts/xiangqi-rank-icons/`, script `.cache/qa/xiangqi-rank-icon-review.mjs`. Bản WebP tổng 799.292 byte; PNG nguồn 10.396.111 byte.

### Nâng cấp trận đấu: popup, Hoàng Mộc, bốc màu và hiệu ứng

Kết quả/lý do kết thúc/Elo và chơi lại nằm trong popup, hỗ trợ đóng/mở lại, xem bàn, sẵn sàng/hủy và tự rematch. Hai thẻ desktop rộng 176–200px, cách bàn 16px sau khi nới từ 8px; nút mở rộng dùng toàn cửa sổ và giữ sidebar, Thu gọn/Escape trở lại. Chỉ còn bàn Hoàng Mộc. UI dùng Noto Sans tiếng Việt; chữ quân dùng tập con Noto Sans SC, cả hai đóng gói local kèm OFL. Máy chủ bốc màu mới bằng `crypto.randomInt(2)` mỗi lần bắt đầu, không đổi thứ tự thành viên; cùng màu hai ván liên tiếp vẫn là kết quả hợp lệ.

Hiệu ứng ăn quân chém tách đôi, vòng xung kích/tia lửa; chiếu hết chém tướng và hiện banner trước popup. Overlay không nhận pointer input. Quân úp giữ mặt trống trong hiệu ứng; không phát lại khi reload, snapshot lặp hoặc catch-up nhiều nước. Reduced motion tắt chuyển động. Đã khép vòng Tab/Shift+Tab trong dialog chung khi browser đưa focus ra ngoài ở nút cuối.

Lượt browser mới đạt **40/40 tổ hợp** OPEN/HIDDEN × sáng/tối × thường/mở rộng × 1366×768, 1366×900, 1920×1080, 768×1024, 375×812. Kiểm tra font tải local, chiều rộng thẻ/khoảng cách bàn, 90 giao điểm, bàn chính diện, không cuộn ngang và Escape thu gọn. 1366×768: bàn rộng khoảng 479px thường và 533px mở rộng. Trận thật ba browser đạt capture OPEN/HIDDEN, privacy người bắt/đối thủ/khán giả, reload không phát lại, popup hòa/thắng/thua, đóng/mở lại, hủy sẵn sàng và tự rematch. Không lỗi JavaScript. Evidence: `artifacts/xiangqi-match-upgrade/results.json` và các PNG cùng thư mục; script `.cache/qa/xiangqi-match-upgrade-review.mjs`.

Chiếu hết đạt cả chủ phòng đỏ và chủ phòng đen: engine xử lý nước hợp lệ `e7e8` trong thế mate một nước trên máy chủ QA local/SQLite riêng, 24 CSS animations, delay popup, reduced motion, focus trap và reload không phát lại. Đây là thế dựng để kiểm tra kết thúc ván qua engine/socket thật, không phải trận khai cuộc đầy đủ. Không lỗi JavaScript; evidence `artifacts/xiangqi-match-upgrade/finish-results.json`, script `.cache/qa/xiangqi-finish-review.mjs` và máy chủ `.cache/qa/xiangqi-finish-server.ts`; không thêm endpoint fixture vào ứng dụng.

Lượt reconnect riêng đạt OPEN/HIDDEN: ngắt socket người đen, người đỏ ăn quân trong lúc đó, nối lại và theo dõi DOM không xuất hiện hiệu ứng bị bỏ lỡ; nước ăn quân trực tiếp tiếp theo vẫn hiện hiệu ứng. Reset snapshot/animation trên connect/disconnect tránh phát lại khi chỉ bỏ lỡ đúng một nước. Popup giữ focus qua cả Tab và Shift+Tab. Evidence `artifacts/xiangqi-match-upgrade/reconnect-results.json`, script `.cache/qa/xiangqi-reconnect-effect-review.mjs`; không lỗi JavaScript.

Được người dùng cho phép cập nhật test đang cố định màu. Test server/E2E đọc màu máy chủ đã bốc để giữ nguyên kiểm tra lượt đi, privacy, reconnect và Elo; E2E đồng thời dùng selectors của UI hiện hành. Không bỏ hoặc skip ca kiểm tra. **4/4 E2E Xiangqi đạt**: HIDDEN capture/privacy/reconnect/spectator/replay/375px, OPEN AI, HIDDEN AI và Ranked fallback/rating/reload/tìm trận mới. **22/22 server test liên quan đạt** (rules/privacy, lifecycle, Ranked và bốc màu); hai hướng bốc màu và bốc lại trong OPEN/HIDDEN được kiểm tra xác định. Client effects **4/4 đạt**. Lint và production build toàn bộ client/server đạt sau thay đổi cuối.

Ảnh chọn lọc và hướng dẫn kiểm chứng tại `artifacts/xiangqi-match-upgrade/gallery.html` và `README.md`. Kết quả 10/12 full Playwright ở bảng trên là evidence lịch sử. Full E2E của mọi game chưa chạy lại sau nâng cấp; hai ca Chess đã nêu giữ nguyên giới hạn.

Card Cờ Tướng ngoài trang chủ dùng ảnh `ada9cc27-e626-4e1b-b40b-4ca662ac2f11.jpg` cho theme sáng và `d29bbbb9-6642-4b1e-b253-df0ca19ec88c.jpg` cho theme tối. Hai bản WebP 1280×800 tổng 268.376 byte, giữ bố cục nguồn; căn phải để ưu tiên bàn cờ khi card hẹp và dùng lớp phủ/chữ riêng theo theme. Browser QA đạt **12/12 tổ hợp** hai theme × 1366×768, 1920×1080, 768×1024, 600×900, 430×932, 375×812; kiểm tra ảnh tải, đổi theme/nhớ sau reload, mở sảnh bằng bàn phím, artwork ba game còn lại và không tràn ngang. Không lỗi JavaScript; lint và client production build đạt. Evidence `artifacts/xiangqi-home-card/results.json` và ảnh cùng thư mục, script `.cache/qa/xiangqi-home-art-review.mjs`.

Đã bỏ lớp bóng cứng tạo thanh đen dưới khung Hoàng Mộc. Banner nước đi hiện tên quân bị ăn (Tốt/Sĩ/Tượng/Mã/Xe/Pháo), “CHIẾU TƯỚNG” và cả hai dòng khi vừa ăn vừa chiếu; chiếu hết giữ banner kết liễu riêng. Quân úp chưa lật chỉ ghi “ĂN QUÂN ÚP”, kể cả khi người bắt được xem danh tính trong dải quân đã ăn. Nước chiếu thường không chém/ẩn tướng. Banner thường hiện 1,5 giây; reduced motion giữ chữ tĩnh và ẩn chuyển động. **11/11 tình huống browser đạt** với engine/socket thật trên máy chủ QA SQLite riêng: sáu loại quân, quân úp chưa lật/đã lật, chiếu không ăn, vừa ăn vừa chiếu và chiếu hết. Mỗi tình huống kiểm tra hai kỳ thủ và khán giả, có cả góc đỏ/đen, desktop tối/mobile 375px sáng với reduced motion, hết hạn banner, reload không phát lại, không tràn ngang và không lỗi JavaScript. Client effects 4/4, lint và client production build đạt sau thay đổi. Thế cờ QA dựng riêng, không thêm fixture vào ứng dụng; evidence/ảnh tại `artifacts/xiangqi-move-notices/`, script `.cache/qa/xiangqi-notices-review.mjs` và máy chủ `.cache/qa/xiangqi-notices-server.ts`. Evidence banner “ĂN QUÂN” chung ở `artifacts/xiangqi-capture-title/` là lượt trước khi bổ sung tên quân.

Lượt nới khoảng cách card kỳ thủ đạt **8/8 tổ hợp** bốn viewport 1366×768, 1920×1080, 1100×768, 375×812 × thường/mở rộng. Desktop đo đủ 16px ở cả hai phía bàn; mobile giữ card đối thủ trên bàn và card mình dưới bàn. Không tràn ngang, đủ 90 giao điểm, Escape thu gọn và không lỗi JavaScript; client production build đạt. Ảnh/JSON ở `artifacts/xiangqi-card-spacing/`, script `.cache/qa/xiangqi-card-spacing-review.mjs`. Evidence 40 tổ hợp ở trên là lượt trước khi tăng khoảng cách.

Đã căn tâm từng card kỳ thủ theo tâm bàn ở chiều dọc, thay cách căn cả cụm card/quân đã ăn khiến card lệch lên trên. Dùng hai hàng grid co giãn đối xứng, không dùng offset cố định. Browser đạt **10/10 tổ hợp** năm viewport 1366×768, 1920×1080, 1100×768, 1080×768, 375×812 × thường/mở rộng; có hai card khác chiều cao do tên dài. Tâm mỗi card desktop lệch tâm bàn dưới 1px, giữ khoảng ngang 16px, quân đã ăn nằm dưới card trong khung chơi; mobile giữ thứ tự dọc và không tràn ngang. Đủ 90 giao điểm, Escape thu gọn, không lỗi JavaScript; client production build đạt. Evidence tại `artifacts/xiangqi-card-centering/`, script `.cache/qa/xiangqi-card-centering-review.mjs`. Bộ `xiangqi-card-spacing` là lượt trước khi căn tâm dọc.

Giới hạn còn lại: migration chưa thử trên PostgreSQL hoặc deploy cloud; chưa hiệu chỉnh Elo bot bằng tập đấu lớn; chưa có kiểm chứng Linux/macOS, nhiều backend hoặc tải production. Quy tắc lặp thế/hòa là policy ứng dụng, chưa phân xử chiếu dai/đuổi quân theo liên đoàn. Các giới hạn này đã ghi trong tài liệu, không gắn nhãn đã kiểm chứng.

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

Test E2E `e2e/platform-flow.spec.ts:41` đã được cập nhật theo UI hiện hành: chờ heading “Bạn đã thua ván này” thay cho câu cũ “Hẹn gỡ ván sau!”. Spec này chạy đạt 1/1; bộ admin E2E (`admin-flow`, `admin-batch2`, `responsive-a11y`) đạt 7/7. Đã chạy nghiệm thu 1920×1080 và 1024×768 cho 19 trang quản trị ở hai theme: 76/76 lượt không tràn ngang, không lỗi console (không lưu ảnh trong repo). Ảnh Chess/Stockfish cũ vẫn ở `artifacts/chess-ranks-375-dark.png`, `artifacts/chess-ranks-375-light.png` và `artifacts/stockfish-practice-375.png`.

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
- Reconnect giữ chỗ 60 giây. Caro/Chess/Xiangqi xử thua khi hết grace và còn đối thủ; Pictionary chơi thường vẫn tiếp tục khi còn từ 2 người (người rời bị bỏ lượt và xóa khỏi bảng điểm); Pictionary Ranked hoặc ván không còn đối thủ hủy, không Elo. Spectator disconnect không kết thúc ván.
- Ngay sau ván, người trong phòng xem được tranh của mọi vòng (bản rút gọn điểm). Replay trong lịch sử trận vẫn chỉ có canvas vòng cuối; chưa có timeline từng nét.
- Chess dùng Stockfish 19; Xiangqi dùng Pikafish/AB-JChess trong các tiến trình UCI có giới hạn. Elo sức mạnh 500–3000 chưa hiệu chỉnh bằng tập đấu lớn. Caro giữ bot cơ bản. Avatar dùng HTTPS URL; không có upload Storage, OAuth hoặc email recovery.
- Chat chưa có retention job xóa định kỳ; chỉ thành viên hiện tại của room còn tồn tại đọc history. Soft-delete moderator giữ bằng chứng audit.
- P3 giữ nguyên roadmap, không đánh dấu hoàn thành.

## Bổ sung: Xu cho phòng chơi thường (nhánh feat/xu-casual-stakes)

- Tiền nạp đổi tên hiển thị toàn site thành **Vàng** (giá trị không đổi: 10.000đ = 80 Vàng). Thêm ví **Xu** (1 Vàng = 1.000 Xu): tặng tân thủ 1.000 Xu lần đầu chạm ví, điểm danh +1.000 Xu/ngày (tài khoản đã đăng ký), đổi Vàng → Xu idempotent.
- Mọi phòng CASUAL PvP của Caro/Cờ vua/Cờ tướng (phòng riêng và ghép trận thường) bắt buộc cả hai người đặt Xu trước khi bắt đầu: mặc định 200 Xu, gợi ý 200/500/1.000/1.500/2.000, tùy chỉnh 200–20.000. Thắng nhận pot trừ phí nhà cái 5%, hòa/trận hủy hoàn lại. RANKED miễn phí (chỉ Elo), đấu bot miễn phí luyện tập, Pictionary chưa áp dụng.
- Skin có cờ `acceptsXu` + `xuPrice` (admin đặt trong Admin → Skins) mua được bằng Xu; các skin còn lại chỉ bán bằng Vàng. Bundle vẫn chỉ bán bằng Vàng ở giai đoạn này.
- Server: `XuWallet`/`XuTransaction`/`MatchStake` (migration `20261213120000_xu_casual_stakes`), khóa Xu tại `room:xu-accept`, thanh toán trong cùng transaction với `persistMatch`, hoàn Xu khi trận bị hủy hệ thống.
- Bằng chứng: `src/tests/xu-stakes.test.ts` (11 test) pass; full server 324 test và client 97 test pass; E2E main-flow/chess-ui phần Xu pass. Lưu ý: 3 E2E sẵn có fail (`chess-ui` resume-banner, `game-experience` Back) đã xác minh fail cả trên code gốc trước nhánh này.

