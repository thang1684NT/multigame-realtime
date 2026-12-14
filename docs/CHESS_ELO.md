# Cờ vua: Stockfish, Elo và huy hiệu

Mỗi tài khoản có ba bộ điểm độc lập: Blitz 3+2, Rapid 10+5 và Long 20+0. Mỗi bộ bắt đầu ở 800 Elo tạm thời, phân hạng qua 10 trận Ranked (K=64), sau đó K=32. Rank được suy ra từ điểm, không lưu huy hiệu riêng trong database. Elo cũ trong `Rating` được giữ để bảo toàn lịch sử; hệ thống mới dùng `ChessRating`.

| Huy hiệu | Elo |
|---|---|
| Đồng / Bronze | 0–799 |
| Bạc / Silver | 800–999 |
| Vàng / Gold | 1000–1199 |
| Bạch kim / Platinum | 1200–1399 |
| Kim cương / Diamond | 1400–1599 |
| Cao thủ / Master | 1600–1799 |
| Đại kiện tướng / Grandmaster | 1800–2199 |
| Tinh anh / Elite | 2200+ |

Các tên bậc là nội bộ, không xác nhận danh hiệu FIDE. UI có bảng mốc Elo, huy hiệu và thanh phân hạng/lên bậc ở trang game, hồ sơ và leaderboard. Leaderboard lọc riêng theo thể thức, mùa và người/bot.

## Cài engine

Chạy `npm run bot:setup` từ gốc. Script tải Stockfish 19 chính thức cho Windows/Linux x64 vào `apps/server/.cache/stockfish`, kiểm SHA-256 qua metadata bản phát hành, lưu giấy phép và đường dẫn mã nguồn đúng phiên bản. Binary không đưa vào Git. Máy/CPU khác cần tải bản phù hợp và cấu hình `STOCKFISH_PATH`.

Engine chạy bằng tiến trình UCI riêng, `Threads=1`, `Hash=32 MiB`, không ponder, không nhận secrets hay database client. Một search tại một thời điểm, hàng đợi tối đa 64, budget 150–800ms và hạ theo đồng hồ còn lại, timeout và restart khi process lỗi. Kết quả chỉ áp dụng nếu cùng phòng/match/FEN/lượt, rồi qua validation `chess.js` của server.

Elo bot 500–3000 là thang sức mạnh mục tiêu của ứng dụng. Nó dùng Skill Level và lựa chọn trong các biến thể MultiPV, không gán trực tiếp 500 vào UCI_Elo. Các nước khai cuộc gần điểm nhau được chọn có trọng số. Lấy mẫu cục bộ 8 lần ở mỗi mức 500/1500/3000 cho 6/4/3 nước mở đầu khác nhau. Điểm Elo thực tế của mỗi hồ sơ bot được cập nhật theo kết quả và độc lập giữa ba thể thức; sức mạnh engine không tăng theo từng trận thắng. Cần một tập đấu hiệu chỉnh lớn trước khi tuyên bố độ chính xác Elo hoặc sức mạnh 3000.

## Ghép trận và điểm

Ưu tiên người thật trong cùng pool: cửa sổ ban đầu ±100 Elo, mở thêm 50 mỗi 10 giây, tối đa ±500. Sau 30 giây, nếu engine khả dụng, chọn bot chưa đang chơi và gần Elo. Không có bot phù hợp thì tiếp tục chờ. Nhãn BOT luôn hiện rõ. Trận hệ thống ghép được tính điểm; bot tự chọn ở phòng luyện tập không tính điểm.

Hủy, disconnect, đổi phòng và rejoin không được hồi sinh queue cũ. Lệnh tìm trận giới hạn 10 lần mỗi 10 giây theo socket trước khi truy vấn database; hủy tìm trận vẫn được phép khi chạm giới hạn. Người chặn nhau không được ghép. Trận hệ thống bắt đầu tự động và khóa cấu hình; kết thúc phải tìm trận mới để ghép theo Elo hiện tại. ChessRatingChange có khóa match/owner và transaction chỉ chốt một lần. Trận ABORTED không tính điểm. Blitz 3+2 và Rapid 10+5 không giới hạn mỗi nước. Long 20+0 có tối đa 60 giây/nước; hết tổng thời gian hoặc thời gian nước là thua, không tự bỏ lượt/tự giải chiếu.

## Database và kiểm thử

Migration `20261212010000_chess_elo_pools` chỉ thêm bảng/cột, giữ điểm và trận cũ. Production dùng wrapper `npm run db:setup` đọc cấu hình server; không db push/reset cloud. Test dùng SQLite riêng và không kết nối Supabase/Redis cloud. CI cài engine trước test. Chạy `npm test`, `npm run lint`, `npm run build`, `LOCAL_TEST_DATABASE=1 npm run test:e2e`.

Ngày 12/12/2026, theo yêu cầu người dùng, migration đã được triển khai lên Supabase schema `multigame` bằng wrapper `npm run db:setup`. Worktree dùng cấu hình từ `apps/server/.env` được Git ignore. Khi chạy ứng dụng với Supabase, bỏ biến `LOCAL_TEST_DATABASE`/`VITEST` và chạy `npm run dev`; client mặc định cổng 5180, API cổng 3100 (đổi từ 5173/3000 để không trùng dự án khác). Nếu đang chạy phiên dev bằng SQLite, dừng và khởi động lại để nạp cấu hình Supabase.

Đã xác minh sau deploy: 7/7 migration đã áp dụng, checksum của migration mới khớp file SQL; 4 bảng mới và cột `MatchRecord.chessPool` truy vấn được bằng Prisma Client. Số lượng bản ghi Account, Room, MatchRecord, Rating và RatingChange không đổi trước/sau deploy. PostgreSQL kết nối thành công và Redis TLS trả PONG.

## Làm việc hoàn toàn trên ổ D

Worktree và engine nằm trong dự án. Khi dùng PowerShell, đặt TEMP/TMP/TMPDIR, npm cache, XDG cache, APPDATA/LOCALAPPDATA và PLAYWRIGHT_BROWSERS_PATH vào `.cache` của worktree trước các lệnh cài/build/test. Không cần thay đổi HOME hoặc cấu hình hệ thống. Bản thân ứng dụng OpenCode có thể ghi log theo cấu hình riêng của harness, ngoài cache của dự án.

Nguồn engine: https://github.com/official-stockfish/Stockfish/tree/sf_19 (GPL-3.0). Khi phân phối binary, giữ giấy phép và cung cấp mã nguồn tương ứng theo GPL.
