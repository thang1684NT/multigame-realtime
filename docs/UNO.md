# MỘT! (UNO) — luật, xếp hạng, skin và bot

`UNO` là khóa game nội bộ; tên hiển thị cho người chơi là **MỘT!** (tránh dùng thương hiệu UNO). Game dành cho **2–6 người**, chơi theo phòng (mã phòng, public/private, spectator, chat như các game khác) và ghép trận ranked cố định 4 người.

## Luật chơi

- Bộ bài chuẩn **108 lá**: mỗi màu (Đỏ, Vàng, Xanh lá, Xanh dương) có một lá 0, hai lá mỗi số 1–9, hai lá mỗi loại Bỏ lượt (Skip), Đổi chiều (Reverse), Rút 2; thêm 4 lá Đặc biệt đổi màu và 4 lá Đặc biệt rút 4. Mỗi người chia 7 lá; lá mở đầu luôn là lá số.
- Đến lượt, đánh được lá khớp **màu hiện tại**, **trị số** hoặc **loại hành động** với lá trên cùng; lá đặc biệt luôn đánh được và bắt buộc chọn màu.
- Không có lá đánh được thì rút 1 lá — được đánh ngay lá vừa rút đó hoặc bỏ lượt. Nếu đã rút, không đánh lá khác trong lượt.
- Bỏ lượt: người kế tiếp mất lượt. Đổi chiều: đảo chiều quay (ở ván 2 người tương đương bỏ lượt đối thủ). Rút 2 / Đặc biệt rút 4: người kế tiếp rút 2/4 lá và mất lượt. **Không xếp chồng** phạt (+2/+4 không chặn nhau).
- Hô **MỘT!**: khi đánh xuống còn đúng 1 lá, người chơi phải bấm hô trong **5 giây**; quá hạn tự động phạt rút 2 lá qua tick máy chủ. Đánh hết bài để thắng không cần hô.
- Hết chồng rút thì xào lại chồng bỏ (giữ lá trên cùng).
- Mỗi lượt có **30 giây**; hết giờ máy chủ tự rút 1 lá rồi chuyển lượt. Người mất kết nối bị bỏ qua lượt; ván nhiều người vẫn tiếp tục khi còn ít nhất 2 ghế hoạt động, về 1 ghế thì ghế còn lại thắng. Người rời phòng giữa ván được giữ làm ghế "đã rời" bị bỏ qua lượt thay vì hủy ván.
- Điểm ván (người thắng nhận): tổng điểm trên tay mọi đối thủ — lá số tính bằng mặt trị, lá hành động 20 điểm, lá đặc biệt 50 điểm. Thứ hạng còn lại xếp theo số lá còn lại tăng dần rồi điểm còn lại tăng dần; người đã rời phòng xếp sau.

## Chế độ chơi

- **Casual**: phòng tự tạo 2–6 người (host bắt đầu khi đủ tối thiểu 2), ghép trận thường, thêm bot điền chỗ, bot tập luyện.
- **Ranked**: ghép cố định **4 người thật** có tài khoản đăng ký (không bot), qua hàng đợi `matchmaking:join` (game `UNO`, mode `RANKED`). Phòng ranked tự tạo cũng phải đủ đúng 4 người.
- **Xu**: ở casual đúng 2 người ngồi, luồng đặt Xu dùng chung hiện có (tự động khóa khi đủ người, pot cho người thắng trừ phí hệ thống; ranked và phòng tập bot không đặt Xu). Phòng UNO từ 3 người trở lên hiện không đặt Xu vì escrow hiện tại chỉ mô hình hóa 2 người — xem giới hạn đã biết cuối tài liệu.

## Xếp hạng (rank)

Điểm xếp hạng UNO dùng bảng `Rating` chung theo game với **điểm khởi tạo 400** riêng cho UNO, sàn 0. Bậc suy ra từ điểm (không lưu huy hiệu riêng), khai báo trong `@multigame/contracts/uno`:

| Bậc | Tên | Điểm |
|---|---|---|
| Tân Thủ | Rookie | 0–499 |
| Tập Sự | Apprentice | 500–799 |
| Thiện Xạ | Skilled | 800–1099 |
| Cao Thủ | Advanced | 1100–1399 |
| Tinh Anh | Elite | 1400–1699 |
| Bậc Thầy | Master | 1700–1999 |
| Đại Cao Thủ | Grandmaster | 2000–2299 |
| Vô Song | Legendary | 2300+ |

Cập nhật điểm chỉ ở ranked: điểm thành tích theo thứ hạng cuối ván (hạng 1 = 1, hạng cuối = 0, nội suy tuyến tính theo số người) trừ kỳ vọng Elo tính từ điểm của các đối thủ trong trận. Hệ số K = 64 trong 10 trận ranked đầu (khởi tạo), sau đó K = 32 (theo mẫu Cờ vua). Mỗi trận chốt điểm một lần theo matchId; trận hủy/không có người thắng không tính điểm xếp hạng. UI hiển thị bậc ở hub xếp hạng, trang hướng dẫn bậc, bảng xếp hạng (lọc `game=UNO`) và hồ sơ người chơi.

## Bot

Bot UNO là port sang TypeScript từ `BasicStrategy` của repo `imjasonh/uno` tại commit `0111223d109ea80f829b92b6f10126552f01f86b` (Apache License 2.0 — xem ghi nguồn trong `apps/server/src/game-engines/uno/uno.bot.ts`): ưu tiên lá hành động, rồi lá số, giữ lá đặc biệt cuối cùng; khi đánh lá đặc biệt chọn màu phổ biến nhất trên tay còn lại. Phần xếp chồng phạt của bản gốc bị lược bỏ theo luật ở trên; sau khi rút bài, bot được đánh lá vừa rút nếu hợp lệ.

Độ khó: **hard** dùng nguyên logic gốc và luôn hô MỘT! kịp hạn; **medium** không ưu tiên lá hành động; **easy** chọn ngẫu nhiên trong các lá hợp lệ, chọn màu ngẫu nhiên và thỉnh thoảng quên hô MỘT!. Bot chỉ chạy ở casual (điền chỗ, đấu tập, thay ghế bot) và mọi hành động đều qua validate của engine. Bot không nhìn tay đối thủ. Mô phỏng headless nhiều ván: `npm run simulate:uno -w server -- --players 4 --games 100`.

## Skin

Hai skin theo mô hình cosmetics của Cờ vua/Cờ tướng (catalog `SkinItem` + bundle trong shop, trang bị theo game):

- **MỘT! Cổ Điển** (mặc định, miễn phí): bàn nỉ xanh, mặt sau confetti, UI mặc định — thư mục `apps/client/public/skins/uno/default/`.
- **Neon Party** (bundle mua bằng Vàng trong shop): bàn neon, mặt sau neon, UI neon — `apps/client/public/skins/uno/neon/`. Hai skin dùng chung 54 mặt trước trong `default/cards` và chung SFX.

Mỗi skin là một cấu hình (bàn ngang/dọc, mặt sau, bộ UI, SFX) phân giải bởi `resolveUnoSkin` ở client từ loadout đã trang bị, nằm trên nền mặc định — đổi skin không đổi code phòng game. Chọn mục trong shop: tab **MỘT!**, bundle "Neon Party MỘT!" gồm 4 món (bàn, bộ bài, giao diện, âm thanh) trang bị theo từng mục hoặc cả bộ.

Ảnh bìa lobby và nền dùng chung toàn game MỘT! (sáng/tối) là `apps/client/public/artwork/uno-light.jpg` và `uno-dark.jpg` (2048×1152, khai báo qua `--uno-hub-background-image` trong `theme.tokens.css`).

## Bảo mật và dữ liệu

- Engine chạy hoàn toàn ở máy chủ; tay bài của đối thủ và thứ tự chồng rút không bao giờ gửi xuống client (chỉ số lá). Spectator chỉ thấy số lá và lá trên cùng.
- Mọi hành động qua Socket.IO được validate bằng Zod strict schema và kiểm tra quyền sở hữu/lượt ở engine; bot cũng qua cùng validation.
- Điểm xếp hạng chỉ cập nhật trong transaction chốt kết quả trận, một lần duy nhất theo matchId.

## Giới hạn đã biết

- Đặt Xu hiện chỉ áp dụng ở casual đúng 2 người (escrow dùng chung mô hình 2 người); phòng 3–6 người chơi không đặt Xu cho đến khi escrow được tổng quát hóa nhiều người.
- Chưa có vòng đấu tới mốc điểm (ví dụ 500 điểm nhiều ván) — mỗi trận xếp hạng là một ván, rematch tạo trận mới.
- Bot ranked không tham gia; hàng đợi ranked chờ đủ 4 người thật.

## Kiểm thử

- Server: `src/tests/unit/uno-engine.unit.test.ts` (luật, hiệu ứng, cửa sổ hô, điểm, rò rỉ thông tin, bot hợp lệ, biên bậc, tích hợp LobbyStore) và `src/tests/uno-socket.test.ts` (phòng qua socket, tay bài riêng từng người, hành động đúng/sai lượt).
- Client: `tests/uno-skin.test.tsx` (phân giải skin, đường dẫn mặt bài, huy hiệu bậc).
- E2E: `e2e/uno-flow.spec.ts` (tạo–vào–bắt đầu ván hai người, tay bài riêng, 375px không tràn ngang).
