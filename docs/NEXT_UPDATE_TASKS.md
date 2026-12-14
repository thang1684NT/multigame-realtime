# Task nâng cấp hệ thống và UI

> Hướng FE hiện hành được thay bằng [FE_REDESIGN_TASKS.md](FE_REDESIGN_TASKS.md), theo ảnh người dùng chốt và gate 95%. Audit/triển khai phòng-social theo [BE_ROOM_SOCIAL_TASKS.md](BE_ROOM_SOCIAL_TASKS.md). Các trạng thái phía dưới là backlog gốc, không phải trạng thái nghiệm thu của hai đợt mới.

> Ngày lập: 11/12/2026. Đây là backlog sau bản P0–P2; tất cả task bên dưới đang TODO, chưa phải chức năng đã triển khai. P3 vẫn giữ trong roadmap.

## Cập nhật đã thực hiện

SYS-01 history/party đã có quan hệ/index/migration và test volume lớn. Đã chuyển `apps/client`, `apps/server`, triển khai FE mới, room security/invitation và các điều chỉnh gameplay qua review. Xem [ARCHITECTURE.md](ARCHITECTURE.md) và [UI_UPDATE_STATUS.md](UI_UPDATE_STATUS.md). Các mục phân tích bản cũ phía dưới là lịch sử của backlog.

## 1. Mục tiêu và nguyên tắc

Cải thiện độ bền dữ liệu, khả năng vận hành và trải nghiệm chơi của bản hiện tại. Giữ React/Vite + Node/Express/Socket.IO, PostgreSQL Code First và Upstash; auth nội bộ username/email + mật khẩu. Chỉ sửa trong dự án, không đưa credentials vào frontend hoặc tài liệu.

Ưu tiên A: xử lý lỗi/điểm yếu hiện hữu và luồng sử dụng chính. B: nâng độ bền, chất lượng chơi và vận hành. C: mở rộng sau khi có số liệu hoặc cấu hình dịch vụ. S/M/L là độ lớn tương đối, không phải cam kết số ngày.

Backlog riêng cho yêu cầu quản trị mới ngày 12/12/2026: [ADMIN_DASHBOARD_TASKS.md](ADMIN_DASHBOARD_TASKS.md), gồm sidebar, dashboard thống kê, quản lý người dùng và các màn hình vận hành. Khi làm phần quản trị của UI-08, dùng các task ADM-01 đến ADM-15 và tiêu chí nghiệm thu trong tài liệu này.

## 2. Căn cứ từ bản hiện tại

- `/matches` lấy 300 trận gần nhất toàn hệ thống rồi mới lọc account trong JSON; lịch sử cá nhân cũ có thể bị bỏ sót. Party tìm membership bằng cách quét tối đa 500 party. Cần truy vấn theo quan hệ/index và phân trang thật.
- Runtime/snapshot và hàng đợi đang ở một Node process; Ranked đang dở bị hủy khi restart. Idempotency game action nằm trong cache RAM có TTL.
- Bot Chess có budget 80ms nhưng vẫn chạy trên event loop chính; cần đo khi nhiều phòng cùng chơi.
- UI chính dùng tab trong `room-page.tsx`; account/social/history/admin tập trung trong `platform-panel.tsx`. Có nhãn “Cấu hình phòng (M1)” và `prompt/confirm` của trình duyệt.
- Chat có history/reaction/report nhưng ẩn người dùng theo socket ID và state cục bộ; cần danh tính ổn định, trạng thái pending/retry và bố cục mobile rõ hơn.
- Đã có design tokens và E2E 375px. Chưa đánh giá trực quan đầy đủ mọi màn hình ở nhiều kích thước trong lần lập backlog này.

## 3. Board task

| ID | Ưu tiên | Task | Độ lớn | Phụ thuộc | Trạng thái |
|---|---|---|---|---|---|
| SYS-01 | A | Sửa truy vấn history/party và phân trang theo account | M | — | TODO |
| SYS-02 | A | Hoàn thiện hợp đồng event và retry/reconnect | M | — | TODO |
| UI-01 | A | Tách màn hình và điều hướng có URL | M | — | TODO |
| UI-02 | A | Hoàn thiện design system và trạng thái phản hồi | M | — | TODO |
| UI-03 | A | Thiết kế lại sảnh, tạo/join phòng và tìm trận | M | UI-01, UI-02 | TODO |
| UI-04 | A | Bố cục phòng chơi và màn hình kết quả | M | UI-02, SYS-02 | TODO |
| SYS-03 | B | Ghi action bền vững, khôi phục Ranked sau restart | L | SYS-02 | TODO |
| SYS-04 | B | Nâng matchmaking/party và xử lý hủy/chờ | M | SYS-01, SYS-02 | TODO |
| SYS-05 | B | Tách bot khỏi event loop, giới hạn tài nguyên | M | SYS-02 | TODO |
| SYS-06 | B | Log, readiness, đo tải và quy trình deploy/rollback | L | SYS-01, SYS-02 | TODO |
| UI-05 | B | Hoàn thiện tương tác Caro và Chess | M | UI-04 | TODO |
| UI-06 | B | Hoàn thiện canvas và luồng Pictionary trên mobile | M | UI-04, SYS-02 | TODO |
| UI-07 | B | Chat, bạn bè, party và notification nhất quán | M | UI-01, UI-02, SYS-04 | TODO |
| UI-08 | B | Hồ sơ, leaderboard/history/replay và trang quản trị | M | UI-01, UI-02, SYS-01 | TODO |
| SYS-07 | B | Chính sách dữ liệu chat, moderation và cleanup | M | SYS-01 | TODO |
| QA-01 | A/B | Kiểm thử hồi quy, accessibility và nghiệm thu UI | M | Theo từng đợt | TODO |
| SYS-08 | C | Quên mật khẩu/email và upload avatar | M | Chốt dịch vụ email/storage | TODO |
| SYS-09 | C | Chuẩn bị nhiều backend nếu đo tải cho thấy cần | L | SYS-03, SYS-04, SYS-06 | TODO |

## 4. Tiêu chí hoàn thành từng task

### SYS-01 — History/party truy vấn đúng

- [ ] Bổ sung quan hệ/index phù hợp cho participant và party membership bằng migration Code First; có phương án chuyển dữ liệu JSON hiện hữu và review SQL.
- [ ] History được lọc theo account ngay trong DB, cursor ổn định, không bị mất trận do số trận của người khác; party không phụ thuộc quét 500 bản ghi.
- [ ] Test account có trận cũ nằm ngoài 300 trận gần nhất và membership ngoài 500 party; vẫn trả đúng, không lộ dữ liệu private.

### SYS-02 — Event/retry/reconnect

- [ ] Đưa schemas/DTO cho các event đang dùng vào contracts; có version, mã lỗi nhất quán và timeout/ack rõ ràng.
- [ ] Cùng action ID, cùng payload trả cùng kết quả; cùng ID khác payload bị từ chối. Client nhận biết state cũ/thiếu event và yêu cầu sync.
- [ ] Test mất ack sau khi action đã xử lý, reconnect nhiều lần, logout/login khác account và spectator; không tạo hành động hoặc membership lặp, không lộ secret.

### UI-01 — Điều hướng

- [ ] Tách lobby, room, account, friends/party, leaderboard, history và admin thành màn hình/component riêng; mỗi màn hình chính có URL và back/forward hoạt động.
- [ ] Đặt socket/session trong phần dùng chung để đổi màn hình không tạo thêm kết nối hoặc tự rời phòng.
- [ ] Đổi nhãn M1/M2 thành tên chức năng; reload link phòng xử lý phiên, mật khẩu, phòng đầy/hết hạn rõ ràng.

### UI-02 — Design system và phản hồi

- [ ] Chuẩn hóa Button/Input/Select/Dialog/Toast/Badge/Tabs, typography/spacing, focus/disabled/loading/error/empty theo tokens.
- [ ] Thay `prompt/confirm` bằng dialog có label, kiểm tra dữ liệu, focus trap và trả focus; hành động nguy hiểm có xác nhận phù hợp.
- [ ] Mỗi thao tác cho biết đang xử lý/thành công/thất bại; lỗi phân biệt mất mạng, mất quyền, hết phiên và dữ liệu sai. Kiểm tra lại hành vi thực tế của các setting đang hiển thị, gồm lọc chat/thông báo.

### UI-03 — Sảnh và tìm trận

- [ ] Chọn game bằng card có luật ngắn/số người; CTA tạo phòng, nhập mã và tìm trận rõ ràng. Mẫu cấu hình là thao tác phụ có giải thích.
- [ ] Card phòng hiển thị sức chứa, game, mode/time, mật khẩu và trạng thái có thể vào; filter/empty/loading/error đầy đủ.
- [ ] Queue hiển thị game/mode/party, thời gian chờ và nút hủy; không báo đã ghép khi thực tế vẫn chờ. Mobile không tràn ngang.

### UI-04 — Phòng và kết quả

- [ ] Desktop ưu tiên bàn chơi, thông tin người chơi/clock và chat; mobile dùng panel/tab hợp lý để vẫn thao tác được bàn.
- [ ] Host controls, ready, spectator và trạng thái mất kết nối dễ nhận biết; không hiện thao tác không có quyền hoặc không hợp lệ giữa ván.
- [ ] Màn kết quả ghi người thắng/lý do, điểm/Elo thực nhận, chơi lại/xem replay/rời phòng; trường hợp ABORTED giải thích riêng, không hiển thị như hòa được tính điểm.

### SYS-03 — Ranked khôi phục bền vững

- [ ] Thiết kế transaction lưu action được chấp nhận, sequence/state quan trọng và idempotency trước ack; snapshot gắn đúng sequence, tránh ghi mỗi mouse move.
- [ ] Recovery áp dụng action chưa có trong snapshot đúng thứ tự, khôi phục clock/deadline và danh tính; chỉ tiếp tục ván đủ dữ liệu, có đường xử lý khi dữ liệu không đủ.
- [ ] Kill/restart ở trước commit, sau commit/mất ack và lúc finish: không mất action đã ack, không thêm nước/điểm lặp, Elo chỉ tính một lần.
- [ ] Chỉ đổi chính sách Ranked đang dùng sau khi test đạt; cập nhật tài liệu và thông báo UI cùng thay đổi backend.

### SYS-04 — Matchmaking/party

- [ ] Có queue entry/version theo danh tính, kiểm tra lại membership/online lúc ghép; cancel/leave/disconnect có hiệu lực với cả nhóm liên quan.
- [ ] Người block nhau không làm toàn bộ queue bị kẹt; timeout và nhóm quá lớn trả lý do rõ ràng. Thiết kế khoảng Elo mở dần theo thời gian chờ cho Ranked.
- [ ] Test join/cancel đồng thời, host party rời, người chơi vào phòng khác lúc chờ; không tự ghép cùng account, không tách party hoặc tạo hai trận cho một người.

### SYS-05 — Bot

- [ ] Chạy tính nước trong worker có giới hạn số job, thời gian, bộ nhớ và queue; không đưa credentials/Prisma vào worker game.
- [ ] Kết quả gắn match/version/turn; bỏ kết quả cũ khi ván kết thúc, rời phòng hoặc đổi state. Mọi nước bot vẫn qua validation server.
- [ ] Đo event-loop lag khi nhiều phòng bot hoạt động; không để job quá hạn làm treo clock/chat/phòng khác.

### SYS-06 — Vận hành và đo tải

- [ ] Structured log có correlation room/match/request và redaction; readiness phản ánh PostgreSQL/Redis, tách khỏi liveness.
- [ ] Đo action/ack p50/p95, event-loop lag, DB pool, reconnect và tỷ lệ lỗi. Bắt đầu baseline đề xuất 100 socket/20 phòng, ghi cấu hình máy/kịch bản/kết quả; đặt ngưỡng nghiệm thu từ số liệu, không coi đây là cam kết tải.
- [ ] Có cấu hình staging/production, graceful drain, migration review, backup/restore rehearsal và hướng dẫn rollback không reset DB.

### UI-05 — Caro/Chess

- [ ] Caro nổi bật nước cuối/đường thắng/lượt; thao tác trên màn nhỏ chính xác. Chess hiển thị ô chọn/nước hợp lệ/check và promotion dialog rõ ràng.
- [ ] Đồng hồ cập nhật dễ đọc; draw/undo có trạng thái chờ/chấp nhận/từ chối, resign có dialog; bàn vẫn do server quyết định kết quả.
- [ ] Cải thiện quân cờ bằng asset/vector phù hợp, hỗ trợ keyboard và nhãn ô; kiểm thử hai người, bot và spectator.

### UI-06 — Pictionary

- [ ] Toolbar màu/cỡ nét/tẩy/clear gọn, cảm ứng không kéo trang khi vẽ; canvas giữ đúng tỷ lệ trên các màn hình.
- [ ] Drawer/guesser/spectator nhận đúng hướng dẫn; timer/hint/điểm và chuyển vòng dễ theo dõi, không lộ đáp án qua DOM/state công khai.
- [ ] Khi reconnect/sync không nhân đôi stroke hoặc mất canvas đã xác nhận; có kiểm thử mobile và ít nhất ba người chơi.

### UI-07 — Chat/social

- [ ] Tin có trạng thái gửi/thất bại/thử lại, không nhân đôi; tải history giữ vị trí cuộn, bộ nhớ/list được giới hạn hợp lý.
- [ ] Ẩn người gửi theo account identity và giữ tùy chọn qua reconnect; report/reaction dùng dialog/feedback nhất quán, đảm bảo quyền server.
- [ ] Party/friend invite có trạng thái gửi/nhận/join; notification badge và inbox đồng bộ sau đọc, đổi account và theo setting người dùng.

### UI-08 — Community/admin

- [ ] Hồ sơ/leaderboard/history có filter/phân trang/skeleton/empty/error; replay có timeline và điều khiển dễ dùng, mô tả đúng giới hạn replay Pictionary hiện tại.
- [ ] Admin tách reports/users/catalog/words/seasons/audit; có tìm kiếm/filter và form xử lý có xác nhận, không dựa vào ẩn nút để phân quyền.
- [ ] Test PLAYER không truy cập admin; MODERATOR/ADMIN thấy đúng quyền; dữ liệu profile public không lộ email/hash/session.

### SYS-07 — Dữ liệu và moderation

- [ ] Chốt retention/giới hạn cho chat/snapshot/session/guest/audit trước khi bật job xóa; cấu hình rõ và có dry-run, không tự xóa dữ liệu cloud khi chưa chốt chính sách.
- [ ] Cleanup theo lô, retry an toàn; bảo toàn bằng chứng report và soft-delete, không làm hỏng cursor hoặc phục hồi tin bị ẩn.
- [ ] Audit đủ người thao tác/đối tượng/lý do/thời gian; test quyền đọc và dữ liệu đã bị ẩn sau restart.

### QA-01 — Gate nghiệm thu mỗi đợt

- [ ] Chạy type/build/lint và test phù hợp phần thay đổi; không bỏ test lỗi để đạt trạng thái xanh. Migration được kiểm chứng ở DB test/staging.
- [ ] E2E guest/account, Caro/Chess/Pictionary, bot/spectator, room private, party/chat/reconnect và phân quyền; thêm ca mất mạng/restart cho phần liên quan.
- [ ] Kiểm tra trực quan lobby/room/result/community/admin tại 375/768/1440px, keyboard/focus/labels/contrast và zero horizontal overflow; lưu ảnh nghiệm thu trong docs/ui.
- [ ] Cập nhật IMPLEMENTATION_STATUS và hai kế hoạch theo mã thực tế; chỉ đánh Done khi có bằng chứng.

### SYS-08 — Email recovery/avatar (cần cấu hình dịch vụ)

- [ ] Chốt email sender và storage trước khi triển khai; giữ auth nội bộ, không chuyển sang Supabase Auth.
- [ ] Reset token dùng một lần/có hạn/lưu băm, rate limit và phản hồi không làm lộ tài khoản tồn tại; revoke phiên theo chính sách đã chọn.
- [ ] Upload kiểm tra quyền, loại/kích thước file, giới hạn lưu trữ và URL public phù hợp; có ca kiểm thử file sai/không có quyền.

### SYS-09 — Nhiều backend (theo số liệu)

- [ ] Chỉ triển khai nếu SYS-06 cho thấy cần; thiết kế một owner cho mỗi phòng, queue/presence dùng chung và adapter đã kiểm chứng tương thích Upstash.
- [ ] Test hai instance/reconnect qua instance khác/owner chết; không split-brain, start match hoặc tính Elo lặp.
- [ ] Ghi nhận giới hạn/chi phí thực tế trước khi thay mô hình một backend; chưa coi task này là hạ tầng đã sẵn sàng.

## 5. Thứ tự triển khai đề xuất

| Đợt | Task | Kết quả bàn giao |
|---|---|---|
| 1 — Độ đúng và nền UI | SYS-01, SYS-02, UI-01, UI-02, QA-01 | History/party truy vấn đúng; session/socket ổn định; điều hướng và component dùng chung |
| 2 — Luồng chơi chính | UI-03, UI-04, UI-05, UI-06, QA-01 | Sảnh → vào phòng → chơi → kết quả/rematch rõ ràng trên desktop/mobile |
| 3 — Social và độ bền | SYS-03, SYS-04, UI-07, UI-08, QA-01 | Khôi phục Ranked có bằng chứng, party/notification và community/admin hoàn chỉnh hơn |
| 4 — Vận hành | SYS-05, SYS-06, SYS-07, QA-01 | Bot không chặn server; đo tải, backup/restore và cleanup có chính sách |
| Sau khi đủ điều kiện | SYS-08, SYS-09 | Email/upload hoặc nhiều backend theo cấu hình và nhu cầu thực tế |

Khuyến nghị bắt đầu Đợt 1. Việc tạo backlog này không tự khởi chạy các đợt triển khai, đổi dịch vụ hoặc thêm tính năng P3.

## 6. P3 tiếp tục giữ trong roadmap

Tournament/bracket, team mode, voice, PWA/mobile app, phân tích ván chuyên sâu, bot Pictionary và economy/cosmetic. Không đưa các mục này vào Done của bản P0–P2 hoặc các task polish ở trên.
