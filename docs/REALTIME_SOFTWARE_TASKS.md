# Task nâng cấp server và realtime trên local

Ngày cập nhật: 13/12/2026. Trạng thái: RT-01 → RT-06 đã hoàn thành phần triển khai và kiểm thử phần mềm trong phạm vi dưới đây. Đã kiểm chứng đủ 29 kịch bản browser E2E qua lượt tổng và lượt chạy lại ca đã sửa. Các giới hạn kiểm chứng được ghi ở cuối tài liệu.

Biên bản kiểm chứng cuối: [benchmarks/final-verification.json](benchmarks/final-verification.json).

Thực hiện trên bản `Lab7`, tập trung tối ưu code và kiểm chứng trên môi trường phát triển. Giữ Node.js/Express/Socket.IO, Prisma và các luật game hiện tại. Có thể bổ sung thư viện đo tải, thread pool và entrypoint worker khi task yêu cầu.

Theo yêu cầu bổ sung “hoàn tất 6 task, chạy được Supabase”, phạm vi đã mở rộng sang áp dụng migration và smoke test trên Supabase/Redis thật sau khi kiểm thử local. Load test vẫn chỉ chạy local cô lập. Phần phần cứng, chọn máy/gói cloud, region, load balancer, CDN, deploy production và mở rộng nhiều server được để sang đợt sau. RoomRouter phân tán, Redis Streams adapter, distributed ownership và BullMQ cũng thuộc backlog sau; sáu task dưới đây dùng một backend quản lý phòng và worker/pool chạy local.

Theo dõi CPU/RAM trong benchmark để phát hiện code gây tốn tài nguyên; đây là đo phần mềm trên môi trường hiện có, không phải yêu cầu nâng cấp máy hay công bố sức chứa production.

## Danh sách task

| Task | Ưu tiên | Nội dung | Phụ thuộc | Trạng thái |
|---|---|---|---|---|
| RT-01 | P0 — nền tảng | Đo baseline và tạo bài load test local | — | DONE |
| RT-02 | P0 | RoomRuntime, event log và checkpoint riêng phòng | RT-01 | DONE |
| RT-03 | P0 | Local rate limit và session cache có thu hồi | RT-01, interface RoomRuntime của RT-02 | DONE |
| RT-04 | P0 | Lobby subscription, delta và gộp cập nhật | RT-01, hợp đồng version/sync của RT-02 | DONE |
| RT-05 | P1 | Tách scheduler đồng hồ, bot, config và persistence | RT-02 | DONE |
| RT-06 | P1 | Thread pool bot Caro và process pool engine UCI | RT-05 | DONE |

Thứ tự triển khai: RT-01 -> RT-02 -> RT-03 -> RT-04 -> RT-05 -> RT-06. Đã lưu report theo từng giai đoạn, rồi tích hợp các sửa race và chạy regression chung. [Báo cáo đo và nghiệm thu](REALTIME_LOCAL_BENCHMARK.md) phân biệt kết quả đo từng giai đoạn với kiểm thử bản tích hợp cuối.

## RT-01 — Đo baseline và tạo bài load test local

Mục tiêu: có số đo hiện trạng để so sánh trước/sau mỗi thay đổi.

Công việc:

- [x] Đo thời gian client gửi nước đi tới ACK cho Caro/Chess/Xiangqi; báo p50/p95/p99 theo event.
- [x] Đo riêng packet middleware, session lookup, Redis rate limit, luật game, snapshot/persistence, serialize/send và thời gian chờ bot. Hook Redis đã có; benchmark local tắt Redis nên không có latency Redis thật trong baseline. Bot queue/search bắt đầu có report từ RT06, không hồi dựng số đo này cho baseline cũ.
- [x] Theo dõi event loop lag, CPU/RAM, số event, payload bytes và số lần ghi DB. Label metric theo loại event/game; dữ liệu định danh và secrets không vào metric label/log.
- [x] Tạo script load test Socket.IO trên local, dùng session/room/game thật. Bổ sung lệnh `npm run test:load:local`; script kiểm tra endpoint và DB test trước khi tạo tải.
- [x] Có kịch bản phòng chơi người, nhiều phòng bot, lobby và Pictionary đang vẽ; tải được cấu hình và tăng dần, dừng được khi lỗi/tài nguyên tăng quá mức.
- [x] Xuất báo cáo baseline chứa commit/build, workload, cấu hình chạy và kết quả. Ghi rõ nếu client tạo tải và server chạy cùng máy để tránh diễn giải sai số đo.

Nghiệm thu:

- [x] Chạy lại cùng workload thu được báo cáo có thể so sánh.
- [x] Xác định thời gian nằm ở I/O, CPU, queue hoặc dữ liệu phát ra.
- [x] Regression/load test dùng dữ liệu local cô lập; không ghi vào Supabase hoặc Redis cloud của ứng dụng.

Bằng chứng RT01: `scripts/load-local.ts`, `infrastructure/observability/realtime.metrics.ts`, `realtime-metrics.test.ts`; [baseline](benchmarks/rt01-baseline.json) và năm report sau có cùng cấu hình mặc định. Baseline 450 DB writes, snapshot 2,215,087 bytes, lobby 406 packets/792,106 bytes; dữ liệu cho thấy snapshot/I/O chiếm phần lớn ACK Chess/Xiangqi. Số mẫu nhỏ; client/server/SQLite cùng process.

## RT-02 — RoomRuntime, event log và checkpoint riêng phòng

Mục tiêu: giảm thời gian chờ ACK bằng cách bỏ snapshot toàn hệ thống khỏi đường xử lý nước đi, đồng thời bảo toàn dữ liệu đã xác nhận.

Phần code chính: `realtime/socket.registry.ts`, `realtime/adapters/snapshot.adapter.ts`, các gateway/game handler và service phòng; bổ sung interface runtime/persistence phù hợp cấu trúc dự án.

Công việc:

- [x] Tạo RoomRuntime với hàng đợi riêng từng phòng. Lệnh người chơi, timeout và kết quả bot cùng đi qua hàng đợi để tránh xen kẽ state qua các lần `await`.
- [x] Chuẩn hóa `clientActionId` đang có, sequence và expected version. Client retry giữ nguyên ID; cùng ID khác payload bị từ chối.
- [x] Với nước đi bàn cờ: kiểm tra -> tạo thay đổi hợp lệ -> commit event nhỏ -> áp dụng state -> phát cập nhật và ACK. Bỏ phụ thuộc vào `await capture()` toàn hệ thống trước ACK.
- [x] Event lưu đủ dữ liệu để dựng lại state, gồm thời gian server và các chuyển trạng thái liên quan như bắt đầu trận, nước đi, timeout, hòa, đầu hàng, undo/rematch theo phạm vi game hiện có. Snapshot giữ dữ liệu riêng tư cần cho khôi phục và không trở thành payload công khai.
- [x] Thêm unique constraint/transaction cho sequence và action để chống trùng bền vững. Tạo schema/migration để review và kiểm chứng bằng DB test riêng. Theo phạm vi bổ sung được người dùng yêu cầu, migration đã được áp dụng và kiểm tra trên Supabase thật sau local.
- [x] Chuyển sang checkpoint từng phòng có thay đổi; gộp yêu cầu ghi, ngăn bản cũ đè bản mới và có retry có giới hạn/quan sát được.
- [x] Giảm upsert lặp match/participant và quét toàn bộ chat trong mỗi nước đi. Giữ transaction/idempotency của kết quả, Elo và ví.
- [x] Lỗi DB hoặc commit chưa rõ kết quả không tạo ACK thành công giả. Retry đọc lại event theo action ID để đối soát; sync trả committed state và không tự tăng version hoặc ghi event mới.
- [x] Có adapter chuyển đổi từ snapshot hiện có; giữ policy Ranked khi restart theo hành vi hiện tại. Dữ liệu event được bảo toàn và replay được trong test; việc bật tiếp tục Ranked sau restart là thay đổi chính sách riêng.

Nghiệm thu:

- [x] ACK không chờ snapshot toàn bộ phòng; hoạt động một phòng không kéo theo checkpoint mọi phòng.
- [x] Mất ACK rồi retry không tạo hai nước đi; restart process không làm mất event đã ACK trong DB test.
- [x] Replay khớp state và clock đã ghi; state cờ úp/từ bí mật vẫn được lọc theo người xem.
- [x] So sánh cùng workload RT-01: số lần ghi/quét dữ liệu, bytes snapshot và latency ACK; giải thích mọi regression.

Bằng chứng RT02: `room-runtime.ts`, `snapshot.adapter.ts`, migration `20261213090000_room_runtime`; `realtime-runtime.test.ts`, `realtime-runtime-admission.test.ts`, `realtime-invite-runtime.test.ts`, `realtime-boundaries.test.ts` và `matchmaking-runtime.test.ts`. Test bao gồm draft isolation, FIFO/đa phòng, action conflict, commit lỗi/mất receipt, replay clock/vault, reconnect/admin/chat và membership khi pairing. [Report RT02](benchmarks/rt02-after.json): 84 writes, checkpoint 248,592 bytes. [Report RT06 cuối](benchmarks/rt06-after.json): 91 writes, checkpoint 237,075 bytes; regression ACK do đổi sang commit durable và SQLite contention được giải thích trong báo cáo.

## RT-03 — Local rate limit và session cache có thu hồi

Mục tiêu: giảm I/O ở packet middleware, giữ kiểm tra quyền và chống lạm dụng.

Phần code chính: `realtime/handlers/packet.middleware.ts`, `realtime/socket-rate-limiter.ts`, auth/session service và admin/account event bus hiện có.

Công việc:

- [x] Rate limit move/draw ngay tại backend quản lý phòng, theo account/event thay vì chỉ socket để tránh reconnect mở lại quota.
- [x] Giữ quota Redis cho nhóm lệnh cần quota toàn hệ thống; cấu hình rõ từng nhóm event. Các kiểm tra login, tạo/join phòng và quyền nhạy cảm vẫn được thực thi.
- [x] Cache phiên có TTL và giới hạn kích thước; gộp lookup đang chạy cho cùng phiên để tránh gọi DB trùng.
- [x] Thu hồi cache khi logout, revoke session, ban hoặc đổi quyền qua event hiện có; có revalidation khi reconnect/bus gián đoạn và fallback theo TTL.
- [x] Quy định hành vi khi Redis/session store lỗi theo loại lệnh; lỗi có thời hạn, không treo middleware vô hạn.
- [x] Dọn entry hết hạn và theo dõi cache hit/miss, số lượt DB/Redis cùng latency middleware.

Nghiệm thu:

- [x] Move/draw thông thường không phát một lệnh Redis rate limit cho từng packet.
- [x] Giảm session lookup lặp; thu hồi/ban/đổi quyền có hiệu lực đúng hợp đồng TTL và event invalidation.
- [x] Đổi socket hoặc retry không vượt quota; không giữ quyền cũ ngoài cửa sổ đã quy định.
- [x] Regression Redis dùng adapter giả cô lập vì chưa có instance test local thật; load/regression không truy cập Redis cloud. Smoke riêng với Redis/Supabase thật chỉ chạy sau khi người dùng mở rộng phạm vi, dùng namespace/dữ liệu riêng và dọn sau chạy. Integration Redis local thật được ghi rõ là chưa thực hiện.

Bằng chứng RT03: `session-cache.ts`, `packet-quotas.ts`, packet middleware và admin/account bus; `realtime-session-quota.test.ts` kiểm tra TTL/giới hạn/coalescing, fresh reconnect, invalidation khi revoke/bus lỗi, quota theo account và Redis timeout fail closed. [Report RT03](benchmarks/rt03-after.json) ghi cache hit/miss và giảm lookup lặp. Các HTTP fresh lookup cùng phiên/generation dùng chung truy vấn đang chạy, tránh 401 giả khi bootstrap đồng thời `/me`, `/parties/mine`, `/notifications`; invalidation vẫn loại kết quả cũ. Full regression sau sửa cache và giữ chỗ bot Ranked đạt 297 test server, 91 test client.

## RT-04 — Lobby subscription, delta và gộp cập nhật

Mục tiêu: giảm fanout và payload, nhất là khi nhiều người đang ở phòng chơi.

Phần code chính: `realtime/adapters/snapshot.adapter.ts`, `realtime/handlers/lobby.handler.ts` và provider/store/lobby phía client.

Công việc:

- [x] Thêm subscribe/unsubscribe cho người xem lobby; reconnect tự đăng ký lại đúng màn hình.
- [x] Thay global `io.emit('lobby:rooms', ...)` trên đường publish phòng bằng kênh lobby có subscription.
- [x] Chỉ đánh dấu lobby thay đổi khi public summary thay đổi; nước đi không đổi summary không tạo broadcast danh sách phòng.
- [x] Gửi delta tạo/sửa/xóa phòng; gộp thay đổi trong cửa sổ cấu hình 200–500 ms. Cập nhật trận và ACK không chờ cửa sổ này.
- [x] Client nhận snapshot ban đầu và sequence/version; xử lý thiếu delta, reconnect và đồng bộ lại mà không mất thay đổi giữa subscribe và snapshot.
- [x] Rà soát payload phòng để tránh phát lặp dữ liệu không đổi, giữ serializer theo viewer và hành vi chat hiện có.

Nghiệm thu:

- [x] Client không subscribe lobby không nhận broadcast danh sách phòng.
- [x] Chơi nước đi không phát lại toàn bộ danh sách khi summary không đổi.
- [x] Subscribe/reconnect vẫn có danh sách đúng, không phòng trùng hoặc phòng đã xóa còn tồn tại.
- [x] Đo trước/sau số packet và outbound bytes bằng workload RT-01. Độ trễ batch được đo qua `coalescedMs` trong integration test lobby có thay đổi summary; cửa sổ chơi ổn định của load test có 0 delta nên không có mẫu latency lobby ở cửa sổ đó.

Bằng chứng RT04: `lobby-publisher.ts`, client `lobby-replica.ts`/`SocketProvider`; `lobby-subscriptions.test.ts`, client `lobby-provider.test.tsx` và `lobby-replica.test.ts`. Test xác nhận subscriber isolation, batch 200 ms, snapshot trong batch, xóa/reconnect và sequence gap. [Report RT04](benchmarks/rt04-after.json): nước đi không đổi summary tạo 0 lobby packets/bytes trong cửa sổ đo, so với baseline 406/792,106; delta có `coalescedMs`, mặc định batch 250 ms.

## RT-05 — Tách scheduler đồng hồ, bot, config và persistence

Mục tiêu: việc đọc config hoặc lưu DB chậm không làm chậm xử lý hết giờ ở phòng khác.

Phần code chính: `jobs/platform-tick.job.ts`, scheduler Pictionary trong lobby handler và interface RoomRuntime/checkpoint.

Công việc:

- [x] Tách nhiệm vụ clock/deadline, phát việc bot, refresh config, cleanup và checkpoint thành các scheduler/service có vòng đời riêng.
- [x] Timeout/clock transition đi qua RoomRuntime và được ghi nhận phù hợp RT-02; action tự kiểm tra deadline authoritative khi xử lý.
- [x] Giữ luật clock, bắt đầu trận, reconnect, timeout và rematch hiện có. UI tính hiển thị từ mốc server, không cần phát toàn bộ state chỉ để đồng hồ chạy.
- [x] Việc I/O chậm có timeout, chống chồng lần chạy và log/metric riêng; một job lỗi không dừng các scheduler khác.
- [x] Dừng và dọn timer khi shutdown/test teardown; kiểm tra tránh rò timer hoặc promise rejection.

Nghiệm thu:

- [x] Giả lập config/persistence chậm không làm scheduler clock khác bị chặn bởi việc chờ I/O chung.
- [x] Nước đi sát deadline và timeout cạnh nhau vẫn cho một kết quả đúng thứ tự, không kết thúc trận hai lần.
- [x] Test clock/ready/rematch và Pictionary hiện có tiếp tục đạt.

Bằng chứng RT05: `jobs/scheduler.ts`, `platform-tick.job.ts`, clock Pictionary cũ đã dừng; `platform-schedulers.test.ts` chặn config/persistence để kiểm tra clock/Pictionary và dọn lifecycle. `scheduler-runtime-deadline.test.ts` tích hợp RoomRuntime, scheduler clock và SQLite: nước đi xếp hàng trước hoặc sau timeout nhưng được xử lý sau deadline đều không lọt qua; chỉ có một event kết thúc, một kết quả TIMEOUT và một lần cập nhật Elo. `turn-rematch.unit.test.ts`, `chess.unit.test.ts`, `xiangqi.unit.test.ts`, `board-clocks.test.ts`, `auto-rematch.test.ts`, Ranked ready/matchmaking và Pictionary tiếp tục được kiểm thử. [Report RT05](benchmarks/rt05-after.json) được lưu trước tích hợp pool.

## RT-06 — Đa luồng cho bot Caro và pool engine UCI

Mục tiêu: nhiều phòng chơi bot được xử lý song song bằng pool có giới hạn, giữ backend realtime phản hồi đều.

Phần code chính: `game-engines/shared/bot.providers.ts`, `infrastructure/bots/stockfish.service.ts`, `infrastructure/bots/uci.process.ts`, `infrastructure/bots/xiangqi-bots.service.ts` và scheduler bot.

Công việc:

- [x] Thêm ComputePool bằng Piscina/worker_threads cho bot Caro; tái sử dụng worker, giới hạn concurrency/queue bằng cấu hình local.
- [x] Thêm EnginePool quản lý nhiều process Stockfish/Pikafish/AB-JChess, giữ các lượt tìm kiếm của từng engine process tuần tự đúng giao thức UCI.
- [x] Dùng giới hạn tổng cho các nhóm engine/thread; không sinh worker/process theo từng socket hay tạo mới cho mọi nước đi.
- [x] Task bot gắn match ID/version, có deadline và hủy việc khi người chơi rời, đổi trận hoặc state đã thay đổi. Chỉ RoomRuntime validate và áp dụng nước đi cuối cùng.
- [x] Queue có giới hạn độ dài và thời gian chờ; bot lỗi có timeout/reset/retry có giới hạn, không chờ vô hạn.
- [x] Đóng worker/process và xử lý việc đang chờ khi shutdown; đo riêng queue wait, search time và tỷ lệ việc bị hủy/lỗi.

Nghiệm thu:

- [x] Nhiều phòng bot được thực thi song song trong giới hạn cấu hình.
- [x] Kết quả bot cũ không lọt vào ván/lượt mới; một engine lỗi không làm dừng backend hoặc các engine còn lại.
- [x] So sánh workload chơi người khi bật/tắt tải bot; báo p95/p99, event loop lag và thời gian chờ bot.
- [x] Soak test local cho thấy worker/process/queue được dọn, không tăng liên tục sau khi tải đã dừng.

Bằng chứng RT06: `bounded-pool.ts`, `caro-bots.service.ts`/worker, `engine-pool.ts`, Stockfish/Xiangqi/UCI services và scheduler; `bot-pool.test.ts` kiểm tra concurrency, queue cap/wait, timeout, retry, worker/UCI hỏng và engine thật. `platform-schedulers.test.ts` loại bot result cũ sau version ABA/rematch, phòng khác vẫn chơi và shutdown dọn các choice đang chờ. [Bật/tắt bot](benchmarks/rt06-human-with-bots.json), [không bot](benchmarks/rt06-human-no-bots.json), [soak 5 chu kỳ](benchmarks/rt06-bot-soak.json): sau mỗi close, active/queued/worker và budget active về 0. Đây là soak ngắn; RSS có tăng nhẹ giữa mẫu, chưa chứng minh ổn định bộ nhớ dài giờ.

## Điều kiện hoàn thành đợt phần mềm

- [x] Có báo cáo trước/sau cho sáu task với cùng workload và điều kiện local, tách riêng số đo server với thời gian client tới ACK.
- [x] Functional test và test lỗi/retry của từng thay đổi đạt; chạy lint/build cùng các regression liên quan trên DB test riêng.
- [x] Không tuyên bố sức chứa production hoặc SLA từ kết quả chạy local. Mốc tải tăng theo khả năng chạy bài test hiện có, không áp chỉ tiêu hàng nghìn CCU cố định cho đợt này.
- [x] Quyền, dữ liệu private, clock, Elo và ví vẫn đúng; có hướng chuyển đổi snapshot/event tương thích dữ liệu.
- [x] Tài liệu ghi những task đã hoàn thành, phần chưa kiểm chứng và các bước đo tiếp theo trước khi triển khai production.

## Giới hạn kiểm chứng và phần Supabase bổ sung

- Sáu task đã có code, test trọng tâm và raw report trước/sau. Full regression sau sửa cache HTTP đồng thời, React Hooks và giữ chỗ bot trong cửa sổ ready: server 297 test (55 file), client 91 test (27 file); lint và build đạt. Lượt E2E tổng đạt 28/29, một ca admin bấm menu trước khi truy vấn tìm kiếm hoàn tất; sau sửa test chờ response và hàng kết quả, chạy lại cả 2 ca admin đều đạt. Như vậy đủ 29 kịch bản đã được kiểm chứng, không ghi là một lượt tổng 29/29. Log local: `.cache/final-regression.log`, `.cache/final-e2e.log`, `.cache/final-admin-e2e.log`, `.cache/final-lint.log`, `.cache/final-build.log`.
- Load test luôn dùng DB SQLite UUID riêng, loopback, Redis tắt. Chưa có integration Redis local thật; các fault test dùng mock và smoke cloud riêng xác minh kết nối/quota thật.
- Benchmark mặc định là smoke 12 lượt; thử bật/tắt bot 60 lượt khoảng 33.5 giây, soak pool 5 chu kỳ. Chưa có benchmark nhiều giờ, nhiều lần lặp hoặc công bố CCU/SLA. Baseline không có số đo bot queue/search và Redis thật; không suy diễn dữ liệu thiếu.
- [Biên bản Supabase](benchmarks/supabase-verification.json): 12 migration đã áp dụng, gồm wallet bundles và RoomRuntime; không có migration lỗi, schema không drift. Hai migration cũ có khác biệt LF/CRLF đã đối chiếu.
- `npm run smoke:cloud` đã xác minh Supabase/Redis thật với namespace riêng: auth, private chat, pairing/ready Ranked, chiếu hết, durable events/checkpoint, backend restart replay từ event, reconnect, duplicate retry và Elo đúng một lần. Dữ liệu smoke đã dọn; có cảnh báo job results vượt 2 giây nhưng kiểm tra cuối/replay vẫn đạt. Đây không phải load test cloud hoặc nghiệm thu triển khai production.

Các bước trước production: bổ sung Redis test local thật; benchmark dài/lặp theo cùng source hash, soak nhiều giờ, đo I/O tại region triển khai và theo dõi cảnh báo scheduler cloud. Chính sách Ranked restart vẫn giữ nguyên; tiếp tục Ranked đang chơi sau restart là việc riêng.

Roadmap dài hạn được giữ tại [REALTIME_PRODUCTION_PLAN.md](REALTIME_PRODUCTION_PLAN.md). Khi hoàn thành đợt này, dùng số đo mới để lập kế hoạch nhiều instance và production riêng.
