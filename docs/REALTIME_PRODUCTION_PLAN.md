# Kế hoạch nâng cấp realtime và production

Ngày: 13/12/2026. Trạng thái: đề xuất triển khai, chưa phải kết quả benchmark hay chức năng đã hoàn thành.

> Phạm vi hiện tại theo yêu cầu mới: ưu tiên sáu task nâng cấp phần mềm trên local trong [REALTIME_SOFTWARE_TASKS.md](REALTIME_SOFTWARE_TASKS.md). Tài liệu này giữ vai trò roadmap dài hạn; phần phần cứng, cloud, nhiều server và production được để sang đợt sau. Thứ tự Task 1–6 hiện hành theo tài liệu phần mềm, thay cho cách gom nhóm ở mục 7 bên dưới.

Phạm vi: bản `Lab7`, React/Vite + Node.js/Express/Socket.IO, Prisma/PostgreSQL, Redis, bot Caro/Stockfish/Pikafish/AB-JChess. Giữ code và thay đổi đang có; kế hoạch này không tự áp dụng migration hoặc thay đổi dịch vụ cloud.

## 1. Quyết định kiến trúc

- Một codebase chia module rõ; có thể chạy các vai trò realtime, bot và background worker bằng entrypoint riêng. Ban đầu triển khai ít tiến trình, mở rộng từng vai trò theo số đo.
- Nhiều phòng được xử lý song song; lệnh trong một phòng được xử lý tuần tự bởi một owner duy nhất.
- Socket dùng async I/O. JavaScript tốn CPU đi vào thread pool; engine UCI đi vào process pool có giới hạn.
- State hoạt động trong RAM của room owner. PostgreSQL giữ nhật ký event và checkpoint để khôi phục. Redis giữ thông tin định tuyến/cache và hỗ trợ truyền sự kiện.
- Nước đi chính thức của game bàn cờ được ACK thành công sau khi event nhỏ đã commit. Snapshot, projection và công việc nền được tách khỏi lần commit này.
- Bật nhiều instance sau khi định tuyến, ownership, checkpoint, chống trùng và khôi phục đã được kiểm chứng.
- Đánh giá sức chứa bằng workload, events/giây, bytes/giây và p95/p99; CCU là một chiều của phép đo.

Kiến trúc đích khi chạy nhiều instance:

```mermaid
flowchart TD
  C[Client] --> L[Load balancer]
  L --> G[Socket.IO gateways - nhiều process]
  G --> R[RoomRouter]
  R --> A[Room owner A - một nhóm phòng]
  R --> B[Room owner B - một nhóm phòng]
  A --> E[(PostgreSQL event log)]
  B --> E
  A --> P[Thread pool và UCI process pool]
  B --> P
  E --> W[Projection và background workers]
  W --> S[(Checkpoint / history / leaderboard)]
  G <--> D[Redis Socket.IO adapter]
```

Gateway và room owner có thể cùng process trong các giai đoạn đầu để giảm số lần truyền lệnh. Chỉ tách thành tầng process riêng khi đo được lợi ích hoặc cần scale độc lập. Redis Socket.IO adapter không thay thế RoomRouter hay cơ chế quản lý state game.

## 2. Chốt hợp đồng nước đi và dữ liệu

Luồng game bàn cờ:

1. Xác thực packet, admission/rate limit, tìm room owner, đưa vào hàng đợi riêng của phòng.
2. Kiểm tra `actionId` đã xử lý chưa, quyền, lượt, expected version và deadline ở server.
3. Tạo state kế tiếp hoặc event hợp lệ mà chưa công bố như state đã xác nhận.
4. Commit event nhỏ cùng kiểm tra sequence và owner epoch trong một transaction PostgreSQL.
5. Cập nhật state RAM từ event đã commit, phát delta và trả ACK chứa sequence/version chính thức.
6. Cập nhật checkpoint, lịch sử và các projection ở nền.

Event có `matchId`, `seq`, `actionId`, `actorId`, loại lệnh, payload/hash payload, thời gian server và `ownerEpoch`. Unique constraint cho thứ tự event và danh tính action. Cùng ID + cùng payload trả lại kết quả đã commit; cùng ID + payload khác bị từ chối. Client retry giữ nguyên action ID. Room version và sequence của trận có thể là hai trường riêng.

Nếu process chết sau commit nhưng trước ACK, lần retry/khôi phục đọc lại event. Nếu DB lỗi hoặc chưa rõ kết quả commit, client giữ trạng thái pending rồi sync/retry cùng ID; server không trả ACK thành công chỉ vì đã sửa RAM. Kết quả trận, Elo và ví có transaction và idempotency riêng, không phụ thuộc việc queue chỉ giao job một lần.

Mục tiêu mất dữ liệu: không mất event đã ACK khi process ứng dụng chết, trong phạm vi cam kết độ bền của PostgreSQL. Khả năng chịu mất cả DB/region phụ thuộc cấu hình replication và backup, phải nghiệm thu riêng.

Pictionary có preview nét vẽ được gộp theo frame; các batch nét vẽ chính thức có ID/sequence và cơ chế sync. Việc bỏ preview khi chậm không được làm mất nét vẽ chính thức. Từ bí mật và vault cờ úp chỉ ở serializer/private state phù hợp.

Socket.IO mặc định không cung cấp đầy đủ khả năng giao lại sự kiện khi mất kết nối; hợp đồng ACK/retry/replay cần nằm ở ứng dụng. Nguồn: [Delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/).

## 3. Các module và công nghệ

| Module | Trách nhiệm | Công nghệ / thời điểm |
|---|---|---|
| RoomRuntime | Hàng đợi riêng mỗi phòng; quyền/lượt/deadline; state authoritative; local rate limit | TypeScript, bắt đầu một process ở giai đoạn 1 |
| GameEventLog / Checkpoint | Ghi event nhỏ; snapshot phòng có thay đổi; replay sau checkpoint; idempotency bền vững | Prisma + PostgreSQL, giai đoạn 1 |
| RealtimeDelivery | Subscription lobby/phòng; delta/version; sync; serializer theo người xem; outbound backpressure | Socket.IO hiện có, giai đoạn 1 |
| SessionCache | Cache phiên có hạn; thu hồi chủ động; đồng bộ lại trạng thái thu hồi khi bus kết nối lại | RAM + Redis/admin bus hiện có, giai đoạn 1 |
| ComputePool | Bot Caro và tác vụ JavaScript được profile là tốn CPU | Piscina trên worker_threads, giai đoạn 2 |
| EnginePool | Pool Stockfish/Pikafish/AB-JChess; timeout, hủy việc, giới hạn CPU/RAM | child_process + pool dùng chung ngân sách tài nguyên, giai đoạn 2 |
| BackgroundJobs | Notification, đối soát thanh toán, tác vụ projection/cleanup cần retry | BullMQ + Redis riêng cho queue khi cần, giai đoạn 2 |
| RoomRouter / Ownership | Tra owner, chuyển lệnh, drain, failover, fencing, matchmaking nhiều instance | Registry Redis + epoch/sequence kiểm tra trong PostgreSQL, giai đoạn 3 |
| Observability | Histogram latency; event loop lag; queue wait; DB/Redis; log có cấu trúc | prom-client + Prometheus/Grafana từ giai đoạn 0; OTel sampled khi cần trace liên process |

Vị trí dự kiến, có thể điều chỉnh theo interface đã có:

```text
apps/server/src/modules/room-runtime/
apps/server/src/modules/room-routing/
apps/server/src/infrastructure/persistence/
apps/server/src/infrastructure/workers/
apps/server/src/infrastructure/queues/
apps/server/src/infrastructure/observability/
apps/server/src/realtime/adapters/
apps/server/src/entrypoints/
```

Worker threads phù hợp với JavaScript tốn CPU; Node đã có async I/O cho socket/DB. Pool được tái sử dụng và giới hạn kích thước. Nguồn: [Node worker_threads](https://nodejs.org/docs/latest-v24.x/api/worker_threads.html), [Piscina](https://piscinajs.dev/).

BullMQ dùng cho công việc nền. Đường nước đi không phải chờ một BullMQ worker nhận job. Event/outbox bền vững trong PostgreSQL cho phép phát lại các job quan trọng nếu Redis/worker bị lỗi. Redis cho queue phải kiểm chứng persistence, `noeviction`, kết nối tự phục hồi và giới hạn connection; không mặc định tái sử dụng nguyên cấu hình Upstash hiện tại. Nguồn: [BullMQ production](https://docs.bullmq.io/guide/going-to-production).

## 4. Lộ trình triển khai và điều kiện qua từng giai đoạn

### Giai đoạn 0 — Đo hiện trạng

- Instrument thời gian client gửi đến ACK, packet middleware, luật game, event commit, checkpoint, DB pool wait, Redis RTT, serialization và outbound bytes.
- Đo CPU/RSS/GC/event loop lag; số phòng, connection, event và queue wait theo loại game. Metric label có tập giá trị hữu hạn; accountId/roomId không trở thành metric label.
- Trace được lấy mẫu; không log payload bí mật, token, vault hoặc credentials.
- Viết workload Socket.IO bằng Artillery, đăng nhập/session giống thực tế; load generator chạy riêng máy với ứng dụng.
- Lưu baseline có commit/build, máy/vCPU/RAM, region, DB/Redis plan, workload, cấu hình và kết quả.

Điều kiện qua: có baseline lặp lại được và xác định thời gian nằm ở network, CPU, DB/Redis hay hàng đợi. Nguồn công cụ: [Artillery Socket.IO](https://www.artillery.io/docs/reference/engines/socketio), [prom-client](https://github.com/prometheus/client_js), [OpenTelemetry JS](https://opentelemetry.io/docs/languages/js/).

### Giai đoạn 1 — Sửa P0 và xây nền đúng dữ liệu

- Thay snapshot toàn hệ thống trên đường ACK bằng event nhỏ và checkpoint riêng phòng. Chỉ đánh dấu dirty sau thay đổi thực sự; gộp checkpoint, bảo đảm checkpoint cũ không đè phiên bản mới.
- Giảm ghi lặp participant/match đang chơi; projection xử lý idempotent từ event. Chat có persistence của chính chat.
- Rate limit move/draw tại room owner; quota nhạy cảm/toàn hệ thống vẫn có Redis. Dùng admission limit ở gateway để chặn flood trước khi định tuyến.
- Cache session kèm hết hạn, revoke/version và kiểm tra lại khi mất/kết nối lại bus. TTL dự phòng giới hạn cửa sổ stale; không bỏ kiểm tra quyền các lệnh nhạy cảm.
- Lobby có subscribe/unsubscribe; chỉ gửi thay đổi public summary và gộp 200–500 ms, tách khỏi cập nhật bàn cờ.
- Snapshot đầy đủ khi join/reconnect/resync; delta cho thay đổi thường xuyên; tránh lặp chat/history trong từng nước đi. Serializer bảo vệ cờ úp/từ bí mật trên mọi đường gửi, kể cả replay.
- Chuẩn hóa actionId/expectedVersion/seq; hàng đợi riêng phòng ngăn xen kẽ state qua các lần await.
- Tách clock scheduler khỏi đọc config, cleanup và persistence. Dùng deadline authoritative, đồng bộ offset giờ client; không phát state chỉ để làm đồng hồ chạy. Không giảm interval chung để chữa mọi loại trễ.

Điều kiện qua: retry không tạo nước đi trùng; event replay khớp state; lỗi DB không trả thành công giả; sát deadline vẫn đúng luật; không lộ private state; benchmark so sánh cùng workload cho thấy phần xử lý thừa giảm.

### Giai đoạn 2 — Đa luồng, nhiều worker và tác vụ nền

- Thêm ComputePool cho bot Caro. Giữ việc validate/apply state authoritative ở owner; worker trả đề xuất gắn `matchId` và version để loại kết quả đã cũ.
- Thêm EnginePool, tái sử dụng process UCI, giới hạn kích thước, timeout, queue depth, queue wait, hủy việc không còn hợp lệ và reset engine lỗi.
- Ngân sách CPU tính tổng realtime process + thread pool + số engine process nhân số thread engine. Khởi đầu engine một thread nếu hỗ trợ; chừa CPU cho realtime và OS. Tôn trọng CPU limit của container.
- Chạy worker nền bằng entrypoint riêng. BullMQ chỉ được bật cho nhóm việc cần retry/phân phối; retry có backoff, job idempotent và khu vực theo dõi job thất bại.
- Payment reconciliation có cơ chế tránh nhiều worker chạy trùng và khóa giao dịch phù hợp; trạng thái ví/đơn hàng vẫn do DB quyết định.
- Queue và outbound buffer đều có trần. Giảm nhịp/gộp preview hoặc public state cũ; giới hạn spectator và người tạo tải; giữ nguyên độ tin cậy của nước đi chính thức, chat đã xác nhận và giao dịch.
- Thử khôi phục một owner sau restart từ checkpoint + events. Lưu đầy đủ mốc clock; policy xử lý downtime và Ranked phải được mô tả, kiểm thử trước khi thay hành vi ABORTED hiện tại.

Điều kiện qua: nhiều phòng bot hoạt động không làm event loop lag vượt gate; stale bot không áp dụng vào ván mới; kill/restart worker không gây nhân đôi kết quả/Elo/ví; queue quá tải trả kết quả có giới hạn thời gian và RAM ổn định.

### Giai đoạn 3 — Nhiều instance và failover

- RoomRouter định tuyến theo room owner; hai người trong cùng phòng có thể nối hai gateway khác nhau nhưng lệnh luôn về một owner.
- Redis registry/cache chứa owner và lease. PostgreSQL cấp owner epoch và kiểm tra epoch/sequence trong cùng transaction append event; server cũ bị từ chối ghi sau khi chuyển owner. Chỉ thêm distributed lock không đủ để chứng minh an toàn.
- Matchmaking/party/invite/presence/action dedup và job scheduling được rà soát để không còn giả định chỉ có một Map RAM hoặc một tick toàn hệ thống. Match assignment có cơ chế claim nguyên tử.
- Snapshot gắn phòng/version, không để nhiều instance ghi đè cùng khóa runtime `main`.
- Bật Socket.IO adapter liên instance và connection recovery. Registry định tuyến lệnh ứng dụng và adapter truyền socket là hai trách nhiệm riêng.
- Giữ polling fallback khi cần tương thích mạng; cấu hình sticky session cho Engine.IO nếu polling được bật. Reconnect vẫn tra owner hiện tại và sync theo sequence.
- Redis client theo vai trò: request fail có thời hạn, subscriber/worker tự reconnect có backoff/jitter; đánh giá lại `reconnectStrategy: false` hiện tại.
- Drain node: ngừng nhận phòng mới, hoàn tất lệnh đang commit, chuyển quyền hoặc khôi phục owner rồi tắt có thời hạn.

Điều kiện qua: test hai gateway/một phòng, kill owner, Redis reconnect, owner cũ sống lại, network partition và deploy drain; không có hai owner cùng commit, không nhân đôi ghép trận hoặc kết quả.

Nguồn adapter/recovery: [Redis Streams adapter](https://socket.io/docs/v4/redis-streams-adapter/), [multiple nodes và sticky session](https://socket.io/docs/v4/using-multiple-nodes/). Recovery socket không thay thế nhật ký game/checkpoint và không bảo đảm mọi outage đều phục hồi được.

### Giai đoạn 4 — Production, capacity và mở rộng tiếp

- Frontend/asset lên CDN; backend persistent VM/container không scale về 0. Đo chọn region gần người chơi và cùng khu vực DB/Redis.
- Health tách liveness/readiness; timeout có giới hạn, shutdown/drain, backup và diễn tập restore; runbook DB/Redis chậm và worker backlog.
- Dịch vụ DB/Redis có tài nguyên và connection budget đủ cho tổng instance/worker. Đo pool wait và truy vấn trước khi tăng pool hoặc compute.
- Canary theo phòng: client hỗ trợ protocol cũ/mới trong thời gian chuyển đổi. Chọn giao thức khi tạo phòng; một phòng không bị chia giữa hai cơ chế owner. Migration additive qua wrapper hiện có và review SQL trước áp dụng.
- Khi đã phát sinh event theo giao thức mới, rollback phải đọc được dữ liệu mới. Không đưa binary cũ chỉ hiểu snapshot toàn hệ thống vào phục vụ các phòng đã chuyển đổi; có phương án forward fix/drain.
- Scale theo p95/p99, CPU/event loop, outbound bandwidth, số phòng và queue wait. Connection dài hạn được drain/chuyển dần; thêm replica không tự phân bố lại mọi connection cũ.
- Giai đoạn đầu ưu tiên một region. Mở region mới khi workload/địa lý cần; mỗi trận vẫn có một home region. Chi phí đi liên region và yêu cầu đồng bộ bền vững phải được benchmark riêng.

Điều kiện qua: đạt mốc workload đã chọn dưới các gate bên dưới, có báo cáo phần cứng/chi phí và số đo khi một node lỗi. Công bố sức chứa theo kết quả nghiệm thu thực tế.

## 5. Mục tiêu nghiệm thu ban đầu

Các ngưỡng sau là mục tiêu thiết kế đề xuất, chưa phải cam kết hoặc kết quả hiện tại. Chốt workload và region trước khi dùng làm gate phát hành.

| Chỉ số | Mục tiêu ban đầu |
|---|---|
| Client phát nước đi tới ACK chính thức | p95 <= 100 ms; p99 <= 200 ms cho khu vực phục vụ, network và durable commit nằm trong phép đo |
| Tính luật game bàn cờ ở owner | p95 <= 10 ms, đo riêng queue wait và I/O |
| Event loop lag | p99 <= 20 ms trên realtime process |
| Lỗi kỹ thuật của lệnh hợp lệ dưới tải nghiệm thu | < 0,1%; báo riêng lỗi game/rate limit/reject quá tải |
| RAM và hàng đợi | Bounded; không tăng liên tục theo thời gian sau warm-up ở tải ổn định |
| Độ bền | Không mất event đã ACK khi kill process; retry không nhân đôi tác dụng |
| Privacy | Không lộ vault/từ bí mật qua snapshot, delta, replay, log hoặc worker payload trả client |
| Khôi phục một owner | Mục tiêu <= 10 giây sau phát hiện lỗi trong môi trường test; đo cả thời gian phát hiện + restore |
| Tài nguyên dự phòng | Chừa khoảng 30% năng lực tại tải thường; test capacity khi thiếu một node |

Ngân sách latency được tách thành RTT + admission/session + room queue + luật + commit + serialize/send. Nếu RTT đã vượt ngân sách, ghi nhận rõ giới hạn mạng và điều chỉnh placement/mục tiêu; không dùng số đo server-only để tuyên bố đạt latency client.

## 6. Ma trận đo tải

- Tăng mốc 1.000 -> 5.000 -> 10.000 CCU; mỗi mốc là bài test, không phải lời hứa số người mà hệ thống chịu được. Tăng tiếp chỉ khi mốc trước đạt gate và có tài nguyên tương ứng.
- Workload tham chiếu: 70% connection ở game bàn cờ, 20% ở phòng Pictionary, 10% ở lobby. Bổ sung suite spectator và suite nhiều phòng nhỏ. Tỷ lệ này là cấu hình khởi đầu, cần thay bằng hành vi thật khi có telemetry.
- Ghi rõ số phòng, người/phòng, bot fraction, stroke batch/giây, nước đi/giây, kích thước packet và fanout. Tối thiểu có suite 10–20% phòng bàn cờ dùng bot và suite dồn nhiều spectator vào một phòng.
- Pictionary thử tới nhịp batch chính thức được cho phép (khởi đầu 30 batch/giây/người vẽ); kiểm tra slow client, reconnect và nét vẽ không bị mất. Kiểm soát payload tối đa như hiện có.
- Mỗi mốc có warm-up, tải ổn định ít nhất 30 phút; bản ứng viên production có soak test 6 giờ. Ghi lỗi và phân vị theo loại game, không chỉ trung bình toàn hệ thống.
- Fault tests: mất ACK sau commit, retry trùng, DB timeout/commit chưa rõ, Redis ngắt rồi trở lại, kill bot, kill owner, owner cũ trở lại, rolling deploy và reconnect burst 10–20% client.
- Test máy tạo tải và mạng không trở thành nút thắt; báo tải từng node, tài nguyên DB/Redis và tổng chi phí. Bộ kiểm thử chức năng local vẫn dùng DB test riêng; không chạy regression/load test vào cloud production.

## 7. Thứ tự thực hiện

1. Baseline + metrics + load harness.
2. RoomRuntime một process + hợp đồng event/idempotency + event log/checkpoint.
3. Rate limit/session cache + lobby subscription/delta + tách clock/config/persistence.
4. ComputePool + EnginePool + background worker, backpressure và recovery một owner.
5. RoomRouter/ownership + shared matchmaking + adapter + hai instance/failover.
6. Canary, soak/fault test, production runbook, đo capacity và scale có kiểm chứng.

Các việc độc lập trong một giai đoạn có thể tổ chức song song khi triển khai, nhưng phải giữ các phụ thuộc dữ liệu/ownership. Kế hoạch chưa ấn định thời gian hoặc cấu hình máy vì chưa có baseline, ngân sách và workload production đã xác nhận.
