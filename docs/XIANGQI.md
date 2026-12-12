# Cờ tướng: cờ ngửa, cờ úp, engine và Elo

`XIANGQI` là một game với hai biến thể `OPEN` (cờ ngửa) và `HIDDEN` (cờ úp). Mỗi biến thể có Elo, phân hạng và leaderboard riêng. Chọn biến thể tại trang game hoặc khi tạo/cấu hình phòng. Có phòng Casual giữa người với người, luyện tập cùng bot và tìm trận Ranked. Quản trị viên có thể lọc phòng/trận/thống kê theo cờ tướng và bật/tắt game trong danh mục; nếu cấu hình `enabledGames` cũ chưa có `XIANGQI`, bật cờ tướng rồi lưu danh mục sau khi triển khai.

## Luật và đồng hồ

- Bàn có 9×10 giao điểm, tọa độ ICCS `a0`–`i9`; Đỏ đi trước. Máy chủ bốc màu bằng `crypto.randomInt(2)` khi bắt đầu từng ván, kể cả chơi lại, Casual/bot/Ranked; không có lựa chọn màu và không đổi thứ tự thành viên phòng. Màu ván mới có thể trùng ván trước. Cờ ngửa kiểm tra cung tướng/sĩ, sông, cản mã/cản tượng, ngòi pháo và hai tướng đối mặt. Hết nước hợp lệ là thua, kể cả không bị chiếu.
- Cờ úp theo cách chơi jieqi của AB-JChess: hai tướng mở; 15 quân còn lại mỗi bên được xáo bằng `crypto.randomInt`. Nước đầu theo vai trò ở vị trí ban đầu, sau đó lật và đi theo danh tính thật. Sĩ đã lật đi chéo tự do, tượng đã lật được qua sông. Luật không phụ thuộc danh tính chưa được phép biết của đối thủ.
- Chỉ người bắt được xem danh tính quân úp bị bắt. Đối thủ và khán giả tiếp tục thấy mặt quân trống với viền đỏ/đen, kể cả sau khi kết thúc. Quân đã lật là thông tin công khai.
- Ranked cố định 20 phút mỗi người, không cộng giờ, tối đa 60 giây mỗi nước. Hết một trong hai đồng hồ là thua; không bỏ lượt hoặc tự đi hộ. Casual mặc định Cờ nhanh 20+0 cũng có 60 giây/nước nhưng không tính Elo. Các lựa chọn Siêu chớp 2+1, Cờ chớp 5+2 và Cờ tiêu chuẩn 60+30 không giới hạn mỗi nước. Tùy chỉnh cho chọn 0,5–90 phút, cộng 0–60 giây và giới hạn mỗi nước 0 (tắt) hoặc 10–300 giây; ô giới hạn chỉ xuất hiện trong Tùy chỉnh.
- Hòa sau 120 nước đơn liên tiếp không bắt quân, kể cả nước tốt; bắt quân đặt lại bộ đếm. Hòa khi cùng thế công khai và lượt đi xuất hiện ba lần, thiếu quân tấn công, hoặc hai người đồng thuận. Với cờ úp, thiếu quân chỉ được xử hòa khi chỉ còn tướng vì sĩ/tượng đã lật vẫn tấn công được.
- Đây là luật của ứng dụng; chưa triển khai phân xử đuổi quân/chiếu dai theo từng liên đoàn. AB-JChess được đặt `ChaseRule=none` để tránh áp dụng một hệ luật khác ở engine.

Server quyết định nước hợp lệ, reveal, kết quả và thời gian. Client chỉ dùng cùng rules core để gợi ý nước đi. Nước đi có `clientActionId` chống xử lý lặp; Zod từ chối trường thừa và giới hạn thao tác theo socket vẫn hoạt động khi không có Redis.

## Điểm và ghép trận

Điểm ban đầu 800. Mười trận Ranked đầu là phân hạng, ẩn tên bậc và dùng K=64; sau đó K=32. Điểm được làm tròn và chặn dưới ở 0. `XiangqiRating` lưu riêng từng owner/variant; `XiangqiRatingChange` có khóa duy nhất match/owner. Kết quả và thay đổi điểm chốt trong một transaction, không tính lại khi retry/reconnect/snapshot ghi trước.

| Bậc | Elo |
|---|---|
| Tân Thủ | 0–799 |
| Tập Sự | 800–999 |
| Cao Thủ | 1000–1199 |
| Tinh Anh | 1200–1399 |
| Kiện Tướng | 1400–1599 |
| Đại Sư | 1600–1799 |
| Đặc Cấp Đại Sư | 1800–1999 |
| Kỳ Tôn | 2000–2199 |
| Kỳ Vương | 2200+ |

Các tên bậc là tên trong ứng dụng. Casual và bot tự thêm không đổi Elo. Leaderboard chỉ hiện tài khoản đã hoàn thành phân hạng; bot có nhãn riêng trong phòng và kết quả.

Ranked chỉ tìm đơn, ưu tiên người cùng biến thể trong cửa sổ ±100 Elo, mở thêm 50 sau mỗi 10 giây, tối đa ±500. Sau 15 giây chưa có người thì ghép bot đang rảnh gần Elo nhất; chuẩn bị hồ sơ bot ngay khi vào hàng đợi. Cả người và bot đều được cập nhật điểm; mỗi hồ sơ bot chỉ chơi một trận cùng lúc. Hủy tìm, đổi phòng, disconnect hoặc thay queue trong lúc truy vấn database không được tạo lại trận cũ. Hai tài khoản cùng tên hiển thị vẫn ghép được bằng nickname phân biệt trong phòng.

## Cài và vận hành engine

Tại gốc worktree trên ổ D, dùng PowerShell:

```powershell
. .\scripts\local-env.ps1
npm.cmd ci
npm.cmd run bot:setup:xiangqi
# Cờ vua và các regression cũ cần thêm Stockfish:
npm.cmd run bot:setup
```

Script giữ npm cache, TEMP/TMP/TMPDIR, APPDATA/LOCALAPPDATA, XDG và browser downloads trong `.cache` của worktree. Không đổi HOME hoặc cấu hình Windows. Nếu đã cài browser/Stockfish ở một thư mục khác trên D, đặt `PLAYWRIGHT_BROWSERS_PATH`/`STOCKFISH_PATH` trỏ vào bản đó trước khi kiểm thử.

Bộ cài tự động hỗ trợ Windows x64 với `tar` có khả năng giải nén ZIP/7z; CI chạy các integration test engine trên Windows. Bản ghim hiện tại:

| Biến thể | Engine | Tag upstream | SHA-256 archive |
|---|---|---|---|
| OPEN | official-pikafish/Pikafish | `Pikafish-2026-09-06` | `41952bbfe2520faceb5902c69e6ab4845cc999841d2b49a95cc1be7867a25e5b` |
| HIDDEN | lxsgx23/AB-JChess | `AB-JChess-20261127` | `eb9ae173eb47f77f824c2e5977c2749e50877bb6a8167b725959f856e16e03fb` |

Các thư mục `apps/server/.cache/pikafish` và `apps/server/.cache/abjchess` giữ executable, NNUE, license, third-party notices và metadata nguồn đúng tag. Các file này không đưa vào Git. Pikafish dùng tên NNUE từ archive; AB-JChess dùng `eval.nnue`. Giữ giấy phép và cung cấp nguồn tương ứng theo điều khoản upstream khi phân phối engine.

Trên nền tảng khác, build engine từ các tag trên rồi cấu hình trong `apps/server/.env`:

```dotenv
PIKAFISH_PATH="/absolute/path/to/pikafish"
ABJCHESS_PATH="/absolute/path/to/abjchess"
ABJCHESS_EVAL_FILE="/absolute/path/to/eval.nnue"
```

Runtime hỗ trợ đường dẫn executable tùy chỉnh; chưa kiểm chứng bản build Linux/macOS trong lần này. Mỗi biến thể dùng tối đa hai process UCI, mỗi process một search và tối đa 64 yêu cầu chờ, `Threads=1`, `Hash=32 MiB`, không ponder. Process chỉ nhận môi trường tối thiểu, không nhận credentials DB/Redis. Timeout hoặc process lỗi được đóng và khởi tạo lại; job cũ không được áp dụng khi phòng, match, state, lượt hoặc số nước đã thay đổi.

Mức 500–3000 nội bộ là sức mạnh ước lượng. Giao diện cho chọn một trong chín bậc, từ Tân Thủ tới Kỳ Vương. Bot dùng nickname người chơi ngẫu nhiên như Chess, không trùng tên trong phòng; không hiển thị nhãn BOT hoặc tên engine ở thông tin đối thủ. Bộ chọn ánh xạ bậc đầu tới 500, các bậc giữa tới mốc tối thiểu của bậc, bậc cuối tới 3000. Pikafish không có Skill Level/UCI_Elo; ứng dụng điều chỉnh thời gian suy nghĩ, MultiPV, dung sai và xác suất chọn nước ngẫu nhiên hợp lệ. AB-JChess không có MultiPV nên dùng search budget và xác suất ngẫu nhiên. Không coi các bậc này là sức mạnh đã hiệu chỉnh. Xem [quy trình hiệu chỉnh](XIANGQI_CALIBRATION.md).

Pikafish nhận FEN sáu trường. AB-JChess nhận `board w|b pools halfmove fullmove`, quân úp là `X/x`, thứ tự pool `R A C P N B`. Pool tính theo thông tin người đang đi được biết, bao gồm quân úp đã bị bắt nhưng người đó chưa biết danh tính; không gửi danh tính bí mật trên bàn cho engine.

## Privacy, khôi phục và persistence

Vault riêng trong `WeakMap<ActiveRoom, XiangqiVault>` giữ danh tính, bộ quân và capture đầy đủ. Socket ack/broadcast luôn dùng `serializeRoomForSocket`; replay và `MatchRecord.finalState/actions` chỉ giữ trạng thái công khai. Snapshot backend có vault để khôi phục Casual và thông tin capture riêng khi reconnect; snapshot này chỉ dành cho server, không có endpoint công khai.

Reconnect giữ chỗ 60 giây. Hết grace khi đối thủ vẫn kết nối thì xử thua và chốt Elo một lần; rời ván chủ động cũng được xử thua. Casual khôi phục cùng đồng hồ khi backend restart. Ranked đang dở được `ABORTED` với lý do `SERVER_RESTART`, không Elo. Phòng Ranked hệ thống khóa cấu hình và yêu cầu tìm đối thủ mới sau trận. Casual chơi lại sau khi mọi người sẵn sàng; bộ quân, đồng hồ, moves và captures được tạo mới.

Migration `20261212030000_xiangqi_variants` thêm enum `Game.XIANGQI`, cột/index biến thể của match và hai bảng Elo. SQL được tạo/đối chiếu từ schema cũ và mới không kết nối database, có thêm CHECK cho identity/variant/điểm không âm. Migration này **chưa áp dụng lên cloud**. Sau khi review và có lịch triển khai, dùng wrapper `npm.cmd run db:setup` để generate/deploy; không dùng `db push`, `db pull` hoặc reset cloud.

## Rules core và giao diện

Giữ rules core tự viết tại `packages/xiangqi-rules` thay cho kế hoạch vendoring `xiangqi.js` ban đầu. Lý do: dùng chung hình học cho OPEN/HIDDEN, bộ đếm không bắt quân của ứng dụng và che thông tin quân úp. `xiangqi.js` chỉ dùng để đối chiếu độc lập; không trở thành dependency runtime. Đã kiểm tra 4.607 thế / 173.557 nước OPEN không mismatch và perft khai cuộc depth 1–4: 44 / 1.920 / 79.666 / 3.290.240. Các con số này kiểm tra sinh nước OPEN, không chứng minh toàn bộ chính sách hòa hoặc luật cờ úp.

Bàn dùng SVG đường kẻ và DOM buttons tại 9×10 giao điểm, chữ Hán, sông/cung và quân tròn. Bàn luôn chính diện, không rotate/skew/perspective/tilt; nút đổi hướng chỉ đảo thứ tự tọa độ. Chỉ giữ bàn Hoàng Mộc, bỏ lựa chọn Thanh Ngọc. Giữ selected/legal/last move/check/capture, âm thanh và reduced motion; hướng bàn/âm thanh lưu local.

Quân dùng chung `XiangqiPiece` cho bàn, replay, quân đã ăn, kỳ phổ và hình chọn biến thể. Mặt quân sáng có viền kép và bóng nhẹ; chữ Hán nằm trong SVG 100×100 với cỡ 52 đơn vị nên co theo mặt quân, không phụ thuộc viewport. Mặt úp không có ký tự hoặc SVG chữ; viền đỏ/đen phân biệt hai bên. Nhãn ô và nhãn quân đã ăn giữ thông tin phù hợp quyền xem cho trình đọc màn hình. Sidebar giãn theo nội dung khi mở tùy chỉnh hoặc hướng dẫn riêng tư.

Trận đấu dùng bố cục Chess với component/CSS Cờ Tướng độc lập. Desktop trên 900px có hai card cùng chiều cao, các hàng tên/hạng/đồng hồ thẳng nhau, quân đã ăn bên trong card; card cách bàn 16px. Bàn giữ tỉ lệ 9×10, mở rộng theo vùng chơi thực tế, bỏ dãy a–i. Sidebar rộng hơn, giữ tỉ số, báo cáo và tab nước đi/chat/người xem; bỏ “Tùy chỉnh kỳ đài”, ẩn scrollbar nhưng vẫn cho cuộn nội dung dài. Hòa/đầu hàng ở cụm riêng phía trên card đối thủ; thông tin Hoàng Mộc, xoay bàn và âm thanh ở cụm riêng phía trên card của mình. Fullscreen dùng API trình duyệt hoặc phủ cửa sổ khi API bị chặn; ẩn sidebar, chat thu gọn góc phải và tin mới hiện 4 giây. Escape đóng chat trước rồi thu nhỏ bàn. Điện thoại hiển thị hai card gọn cạnh nhau trên bàn. Khai cuộc hiện 3–2–1 như Chess, theo startsAt của server; đồng hồ, reconnect, kết quả/Elo và luật riêng tư giữ nguyên.

Kết quả thắng/thua/hòa, lý do kết thúc, delta Elo và Sẵn sàng chơi lại nằm trong popup. Có nút xem lại bàn, đóng/Escape và mở lại kết quả. Casual hỗ trợ sẵn sàng/hủy, tự bắt đầu ván mới khi đủ người; Ranked có nút tìm trận mới. Khi mất kết nối, thao tác chơi lại/tìm trận bị khóa. Popup dùng dialog chung, giữ focus khi Tab/Shift+Tab. Chiếu hết chờ 1,5 giây để xem hiệu ứng trước popup; reduced motion rút xuống 200ms.

Khi ăn quân, hai nửa quân bị chém tách ra cùng đường kiếm, vòng xung kích và tia lửa; chữ hiện giữa bàn trong 1,5 giây theo quân bị bắt: “ĂN TỐT”, “ĂN SĨ”, “ĂN TƯỢNG”, “ĂN MÃ”, “ĂN XE”, “ĂN PHÁO”. Quân úp chưa lật luôn ghi “ĂN QUÂN ÚP”, kể cả với người bắt; chỉ dải quân đã ăn hiển thị danh tính đúng quyền xem. Nếu nước ăn quân đồng thời chiếu, thêm dòng “CHIẾU TƯỚNG”. Nước chiếu không ăn quân hiện “CHIẾU TƯỚNG” và vòng sáng quanh tướng, không chém hoặc ẩn tướng. Chiếu hết giữ hiệu ứng chém tướng thua và banner riêng. Overlay không chặn input, hiệu ứng theo đúng hướng bàn; reduced motion ẩn chém/tia lửa/vòng sáng và giữ chữ tĩnh. Chỉ so sánh hai snapshot công khai liên tiếp trong cùng match; không phát lại lúc reload, đồng bộ lặp hoặc bắt kịp nhiều nước. Quân úp bị ăn vẫn trống trong cả hai nửa hiệu ứng. Khung Hoàng Mộc dùng bóng mềm, đã bỏ lớp bóng cứng tạo thanh đen bên dưới.

Theme cổ trang chỉ áp dụng sảnh/phòng Cờ Tướng qua `.xq-shell`/`.xq-system`, cùng các dialog khi đang ở route Cờ Tướng. Header dùng nền trong suốt như Chess. Homepage và các game khác giữ palette hệ thống hoặc style riêng sẵn có. UI dùng Noto Sans variable 400–800 gồm tiếng Việt; chữ quân dùng tập con Noto Sans SC 600. Font được đóng gói local kèm SIL OFL tại `public/artwork/xiangqi/fonts/`, không gọi dịch vụ font ngoài khi chơi. Cỡ chữ vẫn dùng Design Tokens.

Hai background do người dùng cung cấp được giữ tại `public/artwork/xiangqi/courtyard-dark.png` (ảnh `a012f6bb-1d05-4128-8066-dbf7bd5b23b3`) và `courtyard-light.png` (ảnh `c6bd50cb-d6f5-478e-8f64-0964f41dcc44`). Lớp phủ và nền thẻ riêng giúp controls/chữ rõ trên ảnh. Tab Giải trí có hai khối Đấu với người/Đấu với máy và danh sách phòng bên dưới; tab Xếp hạng giữ bố cục hạng/Elo/thống kê/chọn biến thể/tìm trận như Chess nhưng dùng component và CSS độc lập. Tab Tổ đội vẫn giữ create/join/queue.

Chín huy hiệu từ Tân Thủ đến Kỳ Vương dùng đúng bộ PNG trong thư mục `icon-only` do người dùng cung cấp. Bản hiển thị WebP 512×512 giữ nền trong suốt tại `public/artwork/xiangqi/ranks/`, tổng 799.292 byte so với 10.396.111 byte ảnh nguồn. `XiangqiSeal` dùng chung bộ ảnh cho sảnh, bảng chín hạng, hồ sơ, leaderboard, thẻ kỳ thủ và kết quả; giữ tỉ lệ bằng `object-fit: contain`. Trạng thái chưa đủ 10 trận vẫn dùng biểu tượng phân hạng `rank-seals.svg#placement`. Chi tiết kiểm chứng, ảnh tối/sáng và giới hạn E2E hiện hành ở [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).
