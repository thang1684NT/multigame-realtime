# Kế hoạch role và chức năng – Multigame

> Cập nhật 11/12/2026. Phạm vi được chốt: hoàn chỉnh P0–P2; P3 giữ trong roadmap. Bằng chứng kiểm thử và giới hạn vận hành: [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## 1. Công nghệ và danh tính

React + Vite + TypeScript; Node.js + Express + Socket.IO. Supabase PostgreSQL lưu dữ liệu bằng Prisma Code First; Upstash Redis TLS cho presence và rate limit. Chat nằm trong PostgreSQL, không cần MongoDB.

Tài khoản đăng ký bằng username, email và mật khẩu; đăng nhập bằng username/email + mật khẩu. Backend tự xác thực bằng bcrypt, session token băm và cookie HttpOnly. Không dùng Supabase Auth hoặc Next.js. Khách nhận phiên do server cấp và có thể chuyển thành account, giữ danh tính đang chơi.

## 2. Role và quyền

| Role | Quyền trong bản P0–P2 |
|---|---|
| Guest | Nhập nickname, xem lobby, tạo/join phòng, chơi Casual, chat và xem lịch sử phòng khi còn là thành viên |
| PLAYER | Toàn bộ quyền guest; hồ sơ/avatar URL, đổi mật khẩu, bạn bè/block/invite, party, Ranked, history/replay, rank/achievements và notification |
| Host | Chọn game/cấu hình trước ván, ready requirement, khóa phòng, spectator, thêm bot; start/rematch, kick/mute/chuyển host; không kick hoặc đổi người chơi giữa Ranked |
| Người chơi | Ready, hành động đúng lượt/quyền, resign/draw; undo Caro Casual theo đồng thuận khi được bật trước ván |
| Spectator | Xem/chat theo quyền phòng; không gửi move, vẽ hoặc đoán; không thấy secret Pictionary |
| Bot | Caro/Chess Casual, ba mức dễ/vừa/khó; dùng luật server, không tham gia Elo người |
| MODERATOR | Xem/review report, ẩn chat, ban/unban PLAYER, audit; không tự cấp quyền hoặc đổi game/season |
| ADMIN | Quyền moderator và quản lý catalog game, bộ từ, mùa; cấp role qua CLI nội bộ |
| System | Clock/timeout, reconnect, persistence, kết quả/Elo idempotent, achievements, notification và cleanup |

Role toàn hệ thống khác quyền host của từng phòng. Backend kiểm tra quyền từ phiên; client không thể gửi role/account ID để tự nâng quyền.

## 3. Phạm vi nghiệm thu

| Giai đoạn | Chức năng |
|---|---|
| P0 | React/Node foundation; guest ổn định; lobby lọc theo ba game; tạo/join mã phòng; public/private, mật khẩu; Caro người–người; Pictionary 3–8 người; chat bền vững và chống retry trùng; reconnect giữ chỗ; kết quả/rematch và luật server |
| P1 | Tài khoản nội bộ; hồ sơ/settings/mật khẩu; Chess luật chuẩn/clock/PGN; history/replay; Elo theo game; bạn bè/invite/block; report/mute/ẩn chat/reactions; spectator tùy phòng |
| P2 | Bot Caro/Chess ba mức; season leaderboard; achievements; notification; chống action sai quyền/lượt/spam/tự ghép; party/matchmaking; shared contracts và GameDefinition |
| P3 – roadmap | Tournament/bracket, team mode, voice, PWA/mobile, phân tích ván, bot Pictionary, economy/cosmetic |

## 4. Luật game đã chốt

### Caro

- 15×15, hai người X/O; host X, người còn lại O.
- Thắng từ 5 quân liên tiếp; không áp dụng chặn hai đầu. Hòa khi đầy bàn.
- Server kiểm tra lượt, ô trống, bàn và clock. Có lịch sử nước, resign và đề nghị hòa.
- Undo chỉ Caro Casual, bật trước ván và cần đối phương đồng ý; khi chơi bot có thể hoàn tác lượt phù hợp.

### Pictionary

- 3–8 người, mỗi người vẽ một vòng; bộ từ tiếng Việt trong dự án hoặc bộ từ admin quản lý.
- 30–180 giây/vòng, mặc định 80; server tự đổi vòng theo deadline. Casual cho host/drawer kết thúc sớm; Ranked chỉ tự kết thúc theo luật timer.
- Nét vẽ realtime theo lô, giới hạn stroke/payload/rate. Chỉ drawer nhận secret word; spectator và người đoán nhận state đã lọc.
- Guess chuẩn hóa hoa thường/khoảng trắng/dấu tiếng Việt; điểm theo tốc độ và thứ tự, drawer nhận bonus. Chat chặn phát nguyên đáp án trong vòng.
- Hint theo thời gian; bảng điểm, reveal khi hết vòng, kết quả và rematch.

### Chess

- chess.js xác minh move, castling, en passant, promotion, check/checkmate, stalemate/repetition/insufficient material/fifty-move.
- Clock/increment do server tính; Casual có thể không clock, Ranked phải có clock.
- Host trắng, người còn lại đen; resign, offer/accept draw, rematch, lịch sử SAN, replay và export PGN.
- Bot chỉ Casual; không dùng Stockfish ở bản này.

## 5. Phòng, reconnect và chat

- Mã phòng 6 ký tự; tùy chọn mật khẩu scrypt có salt, khóa người mới, spectator, ready, game/time/word pack.
- Room runtime dùng WAITING/PLAYING; kết quả game nằm trong state, kết quả bền vững dùng IN_GAME/FINISHED/ABORTED. Không đổi cấu hình khi đang chơi.
- Giữ chỗ 60 giây khi rớt mạng, thay socket ID khi trở lại đúng account. Có tin hệ thống vào/rời/mất kết nối/kết nối lại/chuyển host/start/end.
- Hết grace: Caro/Chess xử thua nếu còn đối thủ; Pictionary chơi thường vẫn tiếp tục khi còn từ 2 người (người rời bị bỏ lượt); Pictionary Ranked hoặc ván không còn đối thủ bị hủy, không Elo. Spectator mất kết nối không kết thúc ván.
- Casual khôi phục snapshot sau restart và tiếp tục tính clock theo thời gian thực. Ranked đang dở bị hủy khi restart vì snapshot có thể trễ; không thay đổi Elo. Kết quả đã commit không bị tính lại.
- Phòng chờ/đã xong tự dọn sau 30 phút không hoạt động. Mẫu cấu hình lưu DB có thể nạp sang form tạo phòng ở sảnh.
- Chat text/reaction lưu PostgreSQL; chat:send commit trước ack/broadcast. clientMessageId chống trùng và phát hiện cùng ID khác nội dung.
- History cursor tối đa 50 tin/lần, chỉ thành viên hiện tại được đọc; người ngoài/rời phòng bị từ chối. Tin admin ẩn không được trả lại khi retry, history hoặc restore.
- Có lọc từ do quản trị cấu hình, mute của host, ẩn người gửi ở client, report theo message ID. Chưa có tác vụ xóa chat định kỳ.

## 6. Rank, social và mở rộng

- Account có hồ sơ/avatar HTTPS, cài đặt âm thanh/thông báo/ẩn online; đổi tên một lần mỗi 7 ngày. Avatar là URL, chưa upload file.
- Bạn bè request/accept/remove/block; chỉ recipient chấp nhận; người bị chặn không thể tự bỏ chặn. Invite lưu notification kèm mã phòng.
- Ranked cần mọi người là account đã đăng ký, sẵn sàng, không bot và không account trùng. Matchmaking giữ party cùng trận, chặn ghép người đã block nhau; queue chạy trong một backend.
- Elo độc lập theo game, khởi điểm 1000, K=32; lưu before/after và formula elo-v1-k32. Kết quả/statistics/achievement trong transaction chống tính lặp. Casual không đổi Elo.
- Pictionary Elo dùng điểm đối đầu từng cặp từ tổng điểm. Leaderboard toàn thời gian/mùa cần tối thiểu 3 trận Ranked; guest/bot không lên bảng người.
- Mùa không chồng thời gian, khởi tạo rating mùa bằng reset mềm. Cosmetic thuộc P3.
- Achievements: First Match/Win, Five Wins, Win Streak, Perfect Caro, Checkmate, Fast Guesser, Artist và Three Games; có notification và inbox đánh dấu đã đọc.
- GameDefinition có config/action schema, validateAction/applyAction, outcome, serialize/visibleState và botProvider; shared DTO/Zod ở packages/contracts.

## 7. Hướng vận hành tiếp theo

Backlog nâng cấp hệ thống/UI, thứ tự và tiêu chí nghiệm thu: [NEXT_UPDATE_TASKS.md](NEXT_UPDATE_TASKS.md). Các task này đang TODO; P3 vẫn giữ riêng trong roadmap.

P3 vẫn chưa triển khai. Những tùy chọn từng được đề xuất như OAuth, upload Storage, Stockfish, Glicko-2, adapter nhiều backend, worker pool và Sentry/OpenTelemetry cần triển khai/kiểm chứng riêng khi có nhu cầu. Bản hiện hành là ứng dụng một backend, chưa tuyên bố đã load test production hoặc hỗ trợ nhiều instance.

