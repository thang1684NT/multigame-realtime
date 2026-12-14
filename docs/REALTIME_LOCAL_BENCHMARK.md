# Realtime local benchmark

Ngày đo baseline: 13/12/2026. Raw report: [benchmarks/rt01-baseline.json](benchmarks/rt01-baseline.json).

Chạy từ thư mục `Lab7` bằng `npm run test:load:local`. Script tạo database SQLite riêng có UUID, kiểm tra kết nối DB và endpoint HTTP loopback, tạo phiên khách thật rồi dùng Socket.IO cho create/join/start/move/draw. Server dùng port loopback ngẫu nhiên; không nhận URL bên ngoài và không mở Redis. Database test được xóa sau teardown. Không cần sửa `.env` và không dùng Supabase.

Mặc định: một phòng người cho mỗi Caro/Chess/Xiangqi, hai phòng bot Caro easy, ba client lobby, một phòng Pictionary ba người, 12 lượt với khoảng nghỉ 100 ms. Tải tăng dần qua bốn mức. `LOAD_LABEL` đặt tên report; JSON nằm tại `.cache/realtime-load/`. Để so sánh, giữ cùng các biến và sao chép report cần lưu vào `docs/benchmarks/`, sau đó chạy `npm run test:load:compare -- docs/benchmarks/rt01-baseline.json docs/benchmarks/rt02-after.json`.

| Biến | Mặc định | Ý nghĩa |
|---|---:|---|
| LOAD_HUMAN_ROOMS | 1 | Số phòng cho mỗi game bàn cờ |
| LOAD_BOT_ROOMS | 2 | Số phòng bot Caro; đặt 0 để đo người chơi không có bot |
| LOAD_BOT_DIFFICULTY | easy | easy/medium/hard |
| LOAD_LOBBY_CLIENTS | 3 | Số client đứng ở lobby |
| LOAD_DRAW_ROOMS | 1 | Số phòng Pictionary |
| LOAD_ROUNDS | 12 | Số lượt tải, tối đa 120 |
| LOAD_INTERVAL_MS | 100 | Nghỉ giữa lượt, tối thiểu 25 ms |
| LOAD_RAMP_EVERY | 3 | Số lượt trước khi tăng tải |
| LOAD_MAX_ERRORS | 3 | Dừng khi vượt ngưỡng lỗi |
| LOAD_MAX_RSS_MB | 2048 | Giới hạn RSS process |
| LOAD_MAX_LOOP_LAG_MS | 1000 | Giới hạn event loop lag lớn nhất |

Baseline là smoke run, số mẫu nhỏ; p95/p99 thường trùng max. Client tạo tải, lựa chọn nước đi hợp lệ, server và SQLite chạy **cùng máy và cùng process Node**. Số đo client là từ gửi event đến nhận ACK; số đo server là từ middleware đầu tiên đến ACK. CPU/RSS/event loop là số đo process chung; không thể quy toàn bộ CPU cho backend. Payload bytes là JSON chưa tính WebSocket/TLS/compression. Redis disabled nên không có số đo Redis thực tế; instrumentation có hook khi chạy với Redis test local ở lần kiểm chứng sau. Đây không phải sức chứa production hay SLA.

| Baseline | Mẫu | p50 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|
| Caro client → ACK | 19 | 12.004 | 15.999 | 15.999 |
| Chess client → ACK | 12 | 67.357 | 74.600 | 74.600 |
| Xiangqi client → ACK | 9 | 68.310 | 74.144 | 74.144 |
| draw:stroke client → ACK | 6 | 9.758 | 12.499 | 12.499 |
| Snapshot/persistence | 63 | 57.022 | 69.054 | 70.225 |

Trong cửa sổ đo khoảng 2.88 giây: 450 DB writes, 10 DB reads; snapshot toàn hệ thống 2,215,087 bytes qua 63 lần; lobby 406 packet và 792,106 bytes; event loop p99 25.543 ms, max 30.884 ms; CPU 1187 ms, peak RSS 190,627,840 bytes. Luật Caro/Chess/Xiangqi p95 lần lượt 0.798/2.846/1.367 ms. Chênh lệch luật so với ACK Chess/Xiangqi và thời gian snapshot cho thấy persistence/I/O là phần đáng ưu tiên; Caro baseline ACK đi trước capture nền nên so sánh sau RT02 cần xét độ bền đã được nâng lên.

Module metrics chỉ giữ event/game allowlist, không ghi account ID, socket ID, room code, token, query hay URL database. Mỗi series giữ tối đa 8192 mẫu gần nhất; count/sum bao phủ toàn bộ cửa sổ. Test kiểm tra giới hạn mẫu, lọc label và đo cả I/O lỗi. Bot queue/search được hoàn thiện cùng scheduler/pool; baseline gốc chưa có tách queue bot, cần ghi rõ hạn chế này trong so sánh RT06.

RT03 dùng cache phiên chung theo Prisma client, TTL tối đa 5 giây và 10,000 entry/in-flight; lookup có deadline 1.5 giây. Packet đọc cache mỗi lần; handshake và HTTP xác thực tươi. Logout/register đổi session, admin revoke/ban/đổi quyền gửi invalidation qua event có sẵn. Redis bus error/reconnecting/ready/end/disconnect xóa cache; packet tiếp theo đọc lại. Epoch chống kết quả DB đang chạy làm sống lại phiên vừa thu hồi. Cache fallback theo TTL bảo đảm không giữ quyền cũ quá 5 giây nếu event bị mất.

Move/draw/guess dùng quota chung account/event tại owner local, không reset khi reconnect. Chỉ danh sách explicit `REDIS_PACKET_QUOTAS` (tạo/join/mời/quản lý phòng/chat/matchmaking) dùng Redis; lỗi/timeout 750 ms từ chối các lệnh đó. Không có Redis dùng các guard/quota local đang có. Integration Redis local thật chưa chạy vì không có instance test local trong môi trường; regression timeout dùng adapter giả cô lập. Smoke Supabase/Redis thật được chạy riêng sau khi mở rộng phạm vi, không phải load test cloud.

Report [RT03](benchmarks/rt03-after.json): 38 cache hit, 6 miss/lookup trong workload; 76 DB writes, 77 reads, checkpoint bytes 207,161; Chess/Xiangqi client ACK p95 48.593/39.138 ms, event loop p99 22.053 ms. Caro tăng p95 từ 15.999 lên 91.290 ms do nay ACK chờ commit durable (baseline ACK trước capture nền), cùng contention SQLite khi nhiều event commit. Số mẫu nhỏ và số lượt bot khác nhau (19 →17 Caro) nên cần workload dài hơn trước đánh giá percentile ổn định.

## Kết quả RT-02 → RT-06 đã kiểm chứng

Ngày hoàn tất: 13/12/2026. Sáu raw report dùng cùng cấu hình mặc định đã lưu: [RT01](benchmarks/rt01-baseline.json), [RT02](benchmarks/rt02-after.json), [RT03](benchmarks/rt03-after.json), [RT04](benchmarks/rt04-after.json), [RT05](benchmarks/rt05-after.json), [RT06](benchmarks/rt06-after.json). Cả sáu lượt không có lỗi và không dừng sớm. Đây là các lần đo ở từng giai đoạn code, cùng Node 24.16.0/Windows x64; report ghi commit nền, trạng thái dirty và source hash khi có. Tải bot chạy bất đồng bộ nên số ACK Caro thực tế dao động dù cấu hình giống nhau.

| Giai đoạn | DB writes | Snapshot/checkpoint bytes | Lobby packets/bytes | Event loop p99 ms |
|---|---:|---:|---:|---:|
| RT01 baseline | 450 | 2,215,087 | 406 / 792,106 | 25.543 |
| RT02 | 84 | 248,592 | 406 / 792,106 | 20.595 |
| RT03 | 76 | 207,161 | 378 / 737,478 | 22.053 |
| RT04 | 86 | 265,345 | 0 / 0 | 21.299 |
| RT05 | 96 | 238,141 | 0 / 0 | 27.869 |
| RT06 | 91 | 237,075 | 0 / 0 | 22.462 |

Lobby ở bảng này là phần phát danh sách/delta trong cửa sổ chơi ổn định sau subscribe ban đầu. Tạo/xóa/đổi summary vẫn phát delta khi có thay đổi. Snapshot RT01 là toàn hệ thống; từ RT02 là checkpoint từng phòng, chưa bao gồm bytes event log. Đến RT06, DB writes giảm 79.8% và bytes checkpoint giảm 89.3% so với baseline trong lượt đo này.

| Giai đoạn | Caro client p95 ms | Chess client p95 ms | Xiangqi client p95 ms | draw:stroke client p95 ms |
|---|---:|---:|---:|---:|
| RT01 baseline | 15.999 | 74.600 | 74.144 | 12.499 |
| RT02 | 53.015 | 66.844 | 64.444 | 49.076 |
| RT03 | 91.290 | 48.593 | 39.138 | 15.696 |
| RT04 | 130.705 | 143.830 | 99.546 | 110.177 |
| RT05 | 67.302 | 78.256 | 125.389 | 93.771 |
| RT06 | 41.549 | 52.466 | 43.076 | 59.721 |

Từ RT02, ACK chờ commit RoomEvent trước khi áp dụng state và phát cập nhật. Vì vậy Caro/draw chịu thêm chi phí lưu bền vững so với baseline ACK trước capture nền. Các lượt RT03–RT05 có spike DB/SQLite contention và số mẫu nhỏ; không thể quy mọi thay đổi percentile cho riêng một commit tối ưu. RT06 server middleware → ACK p95 Caro/Chess/Xiangqi/draw lần lượt 39.729/50.477/41.979/58.134 ms; các số client ở bảng có cả chờ scheduling và truyền socket local. CPU process chung RT06 là 1,188 ms, peak RSS 246,722,560 bytes; baseline tương ứng 1,187 ms và 190,627,840 bytes. Worker tái sử dụng tăng bộ nhớ cư trú, và số đo CPU process chung vẫn chứa cả phần tạo tải.

RT05 tách clock/deadline, bot dispatch, config, cleanup, kết quả, matchmaking và checkpoint với overlap guard và lifecycle riêng. Test chặn config/persistence xác nhận clock phòng khác và Pictionary vẫn hết hạn; timeout, nước đi sát deadline, ready/rematch và teardown được kiểm tra. Reconnect, disconnect, admin, hide-chat, pairing và ready expiry đều đi qua RoomRuntime; test lỗi commit/mất ACK/retry xác nhận draft không xuất hiện trước commit và kết quả/Elo không ghi hai lần. Ranked đang chơi khi restart tiếp tục giữ chính sách hủy hiện tại.

RT06 dùng worker_threads Caro và EnginePool cho Stockfish/Pikafish/AB-JChess. Mặc định ngân sách tổng 6 worker/process: Caro 2, Stockfish 2, Pikafish 1, AB-JChess 1; mỗi engine UCI dùng một thread. Queue, queue wait và search đều có giới hạn; task lỗi có reset/retry hữu hạn, task cũ bị bỏ, RoomRuntime xác nhận lại state trước khi áp dụng. Test có worker thật, UCI process local lỗi/hang và engine thật.

## Đo chơi người khi bật/tắt bot và soak

Hai report [không bot](benchmarks/rt06-human-no-bots.json) và [hai bot hard](benchmarks/rt06-human-with-bots.json) dùng cùng source hash, một phòng người mỗi game, một Pictionary, ba lobby clients, 60 lượt/500 ms và ramp mỗi 15 lượt. `LOAD_INDEPENDENT_BOT_RAMP=1` giữ ramp phòng người/drawing độc lập số phòng bot; đặt `LOAD_BOT_ROOMS=0` hoặc `2`, `LOAD_BOT_DIFFICULTY=hard`, `LOAD_ROUNDS=60`, `LOAD_INTERVAL_MS=500`, `LOAD_RAMP_EVERY=15` để chạy lại. Hai lượt khoảng 33.5 giây, không lỗi.

| Metric | Không bot p95 / p99 ms | Hai bot p95 / p99 ms |
|---|---:|---:|
| Caro client → ACK | 52.304 / 68.514 | 66.369 / 83.616 |
| Chess client → ACK | 49.508 / 50.818 | 50.003 / 53.469 |
| Xiangqi client → ACK | 64.516 / 65.190 | 65.226 / 68.874 |
| draw:stroke client → ACK | 25.873 / 78.677 | 18.663 / 48.009 |
| Event loop delay | 19.497 / 22.135 | 20.414 / 23.544 |

Caro series khi bật bot gồm cả ACK nước người trong phòng bot nên có 70 mẫu so với 60; Chess/Xiangqi/drawing giữ số mẫu lần lượt 45/30/60. Bài này cho thấy mức ảnh hưởng quan sát được ở tải nhỏ; percentile drawing tốt hơn một lượt không chứng minh bot làm nhanh hơn. Bot queue Caro p95/p99 0.316/0.316 ms, search 178.948/178.948 ms trong lượt có bot; default RT06 tương ứng queue 0.213/0.213 và search 183.721/183.721 ms, có chi phí khởi động worker.

Chạy `npx tsx apps/server/scripts/soak-bots-local.ts` từ repo root để lặp pool/engine local; `BOT_SOAK_CYCLES` mặc định 5. [Report soak](benchmarks/rt06-bot-soak.json) chạy 5 chu kỳ, tổng 80 Caro, 20 Stockfish, 10 Pikafish và 10 AB-JChess search; không task lỗi/timeout/reject. Đỉnh ngân sách 6/6; sau mỗi close, active/queued/worker đều về 0, pool đóng và budget active về 0. Queue p95 Caro/Chess/Xiangqi là 205.106/864.524/640.160 ms, search p95 là 167.415/865.484/640.597 ms. RSS ở mẫu sau các chu kỳ tăng từ 135,942,144 lên 138,739,712 bytes; bài ngắn này xác nhận dọn tài nguyên pool, chưa chứng minh ổn định bộ nhớ trong soak nhiều giờ.

## Regression và Supabase thật

Biên bản cuối: [final-verification.json](benchmarks/final-verification.json). Smoke local bổ sung sau sửa cuối có 0 lỗi, không dừng sớm; chạy cùng thời điểm E2E trên một máy nên chỉ dùng kiểm tra chức năng, không thay thế các report so sánh cùng điều kiện bên trên.

Kiểm chứng cuối: server 297 test (55 file) và client 91 test (27 file) đạt; lint toàn repo và build server/client đạt. Bao gồm sửa HTTP session fresh lookup đồng thời gây 401 giả, React Hooks khi chuyển game trong phòng và giữ chỗ bot Ranked trong 15 giây chờ ready. Hai test tích hợp `scheduler-runtime-deadline.test.ts` xác nhận nước đi/timeout xếp hàng theo cả hai thứ tự chỉ tạo một kết quả và một lần Elo. Các regression còn kiểm tra private state cờ úp, event replay, undo/rematch, clock, matchmaking, admin và ví. E2E tổng đạt 28/29; ca admin còn lại được sửa để chờ truy vấn tìm kiếm hoàn tất trước khi mở menu, rồi chạy lại cả 2 ca admin đều đạt. Đủ 29 kịch bản đã được kiểm chứng qua lượt tổng và lượt chạy lại; không phải một lượt tổng 29/29. Các test cũ được cập nhật theo UI radio, ready Ranked, query game của skin và luật timeout LOSS hiện tại. Redis test local thật chưa chạy; fault/timeout/session/quota dùng adapter giả cô lập.

Theo yêu cầu bổ sung sau giai đoạn local, ứng dụng đã dùng Supabase được cấu hình, schema `multigame`, kết nối session/direct cổng 5432. [Biên bản xác minh](benchmarks/supabase-verification.json) ghi 12 migration đã áp dụng, gồm PayOS wallet bundles và RoomRuntime; không có migration lỗi. Hai migration cũ có checksum khác do LF/CRLF đã được đối chiếu, schema không có drift; không sửa migration đã áp dụng chỉ để đổi line ending.

`npm run smoke:cloud` đã đạt với Socket.IO local kết nối Supabase/Redis thật: đăng nhập, quota, private chat, Ranked pairing/ready, chiếu hết, duplicate retry và Elo đúng một lần. Script dừng backend, xóa checkpoint chỉ của namespace smoke để buộc replay RoomEvent, dựng backend mới, reconnect và xác nhận nước đi/trận/rating đã lưu vẫn đúng; retry action cuối không tăng event hoặc Elo. Dữ liệu smoke có namespace/account riêng và được dọn. Đây là smoke ít thao tác, không chạy load test lên cloud. Có cảnh báo job results vượt 2 giây trong lượt cloud; kết quả cuối, replay và kiểm tra Elo vẫn đạt. Cần đo I/O cloud dài hơn trước khi đặt deadline vận hành hoặc công bố SLA.

Các bước đo tiếp theo: Redis instance test local thật, benchmark dài hơn và lặp nhiều lượt theo cùng source hash; soak nhiều giờ; kiểm tra độ trễ DB/Redis tại region triển khai. Kết quả trên không xác nhận sức chứa production hay nhu cầu mở rộng nhiều server.
