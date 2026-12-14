# FE — Làm lại toàn bộ UX/UI theo mẫu đã chọn

> Yêu cầu hiện hành của người dùng: UI hiện đại, trưởng thành, có chiều sâu, ít chữ/dễ dùng; Dark/Light; độ giống mẫu từ 95% trở lên. Frontend mới đã được triển khai; trạng thái và bằng chứng tại [UI_UPDATE_STATUS.md](UI_UPDATE_STATUS.md). Gate độ giống 95% chưa được nghiệm thu.

## Mẫu chuẩn và phạm vi

![Mẫu người dùng chọn](ui/reference/approved-game-launcher.png)

Nguồn chuẩn duy nhất: `docs/ui/reference/approved-game-launcher.png`, bản sao nguyên vẹn từ ảnh người dùng gửi. SHA-256: `F4F8EE19E210FC139B91151454599F413BBC34188E7F8850C91ADBA8B6646922`.

- Header ngang: logo, Khám phá/Bạn bè/Xếp hạng, theme, notification, avatar. Không quay về sidebar dashboard của mẫu đã bị từ chối.
- Dark: nền midnight/indigo có ánh sáng/sóng nền; Light: nền pearl/hồng tím nhẹ. Coral là CTA; game có màu riêng. Không giữ xanh lá làm màu chủ đạo.
- Bố cục bento: Chess lớn bên trái, Caro và Vẽ đoán chữ xếp bên phải; art lớn, có chiều sâu. Dưới là hàng phòng gọn và nhóm bạn online.
- Giữ đúng hình thái, tỷ lệ, góc nhìn/chất liệu/ánh sáng artwork và typography; không thay bằng emoji/icon đơn giản hoặc chỉ đổi màu CSS.
- Card game chỉ có tên, số người và CTA; cấu hình, luật, thao tác quản trị mở ở màn/dialog phù hợp. Không dồn form dài vào một card.
- Cả lobby, phòng chờ, ba game, chat, friends/party/invite, auth/profile, rank/history/replay, notification và admin đều nằm trong phạm vi FE mới.
- React/Vite + Node giữ nguyên. Không Next.js, không Supabase Auth. Dữ liệu thật; fixture chỉ dùng cho visual test.

## Cách nghiệm thu yêu cầu 95%

1. Ảnh mẫu gồm hai khung ứng dụng và nhãn trình bày DARK/LIGHT bên ngoài. Chốt riêng khung Dark/Light và viewport có cùng tỷ lệ trước khi đối chiếu; không so cả ảnh hai theme với một trang đơn hoặc kéo méo mẫu.
2. Tạo bộ ảnh chuẩn cố định cho từng theme; ghi crop bounds, viewport, browser/font, scale trong manifest. Khóa nguồn ảnh gốc bằng hash trên.
3. Chụp frontend ở cùng viewport/scale và dữ liệu fixture. So sánh cạnh nhau, overlay và diff; chỉ mask dữ liệu biến động đã khai báo (avatar cá nhân, tên phòng thật, online count), không mask header/card/artwork/CTA để làm điểm đẹp hơn.
4. Mục tiêu lobby: similarity SSIM từ 0.95 trở lên cho từng theme trên baseline đã chốt, đồng thời checklist bố cục/artwork/màu/chữ/khoảng cách/viền/đổ bóng đạt từ 95/100. Không dùng riêng nhận xét “trông giống” để tuyên bố đạt.
5. Nếu chưa đạt, giữ trạng thái chưa nghiệm thu và lưu diff cần sửa; không sửa baseline chạy theo frontend để vượt ngưỡng.
6. Ảnh hiện tại chỉ mô tả lobby. Các màn khác cần mockup/đặc tả cùng hệ thống thiết kế trước khi code; không gắn nhãn “giống 95% mẫu gốc” cho màn không có ảnh đối chiếu. Sau khi có baseline riêng, áp dụng cùng quy trình.

## Board FE

| ID | Ưu tiên | Task | Phụ thuộc | Trạng thái |
|---|---|---|---|---|
| FE-01 | A | Chuẩn hóa mẫu, xuất artwork/background/logo/icon dùng được ở độ phân giải thật | — | Asset đã tạo; baseline/diff còn thiếu |
| FE-02 | A | Design tokens và component Dark/Light | FE-01 | Đã triển khai; QA toàn bộ contrast còn thiếu |
| FE-03 | A | App shell, URL và session/socket dùng chung | FE-02 | Đã triển khai; E2E giữ socket qua điều hướng đạt |
| FE-04 | A | Lobby bento khớp mẫu từ 95% | FE-01–03 | Đã triển khai full-width theo yêu cầu mới; gate 95% chưa đo |
| FE-05 | A | Dialog chọn game/tạo phòng/nhập mã/mật khẩu và tìm trận | FE-02–04, API security | Đã triển khai; create/join E2E đạt |
| FE-06 | A | Phòng chờ, ready, host controls, khóa/password, spectator và kết quả | FE-03, FE-05 | Đã triển khai; auto-rematch/ready/clock tests đạt |
| FE-07 | A | Bàn Caro/Chess và canvas Pictionary theo design mới | FE-02, FE-06 | Đã triển khai; ba game E2E đạt; Chess theo chỉnh sửa mới |
| FE-08 | A | Bạn bè, lời mời phòng, party, notification và chat | FE-02–03, API invite | Đã nối UI; backend integration đạt; social UI E2E còn thiếu |
| FE-09 | B | Auth/profile/settings, đổi mật khẩu | FE-02–03 | Đã triển khai; auth E2E đạt |
| FE-10 | B | Rank/mùa, history cursor và replay | FE-02–03, history API | Đã triển khai; Chess replay/history E2E đạt |
| FE-11 | B | Admin/moderator tách khu vực | FE-02–03 | Đã triển khai; admin browser QA còn thiếu |
| FE-12 | A/B | Responsive, chuyển động và accessibility | Theo từng màn | 375px/1366px và keyboard đã kiểm tra; matrix còn thiếu |
| FE-13 | A/B | Visual diff và E2E nghiệm thu toàn bộ FE | Mỗi đợt | 69 unit/integration + 5 E2E đạt; visual gate còn thiếu |

## Chi tiết và tiêu chí Done

### FE-01 — Reference/assets

- [ ] Lưu manifest Dark/Light, khung/tỷ lệ và baseline; giữ nguyên ảnh gốc đã chọn.
- [ ] Có artwork Chess/Caro/Pictionary và background riêng chất lượng cao, đáp ứng crop/position của mẫu; không dùng ảnh chụp nguyên trang làm frontend hoặc để nút/thông tin nằm chết trong bitmap.
- [ ] Asset nằm trong dự án; logo/icon/vector/thư viện có nguồn rõ. Kiểm tra độ nét, ánh sáng và màu trên cả hai theme.

### FE-02 — Hệ thống thiết kế

- [ ] Tokens cho màu/surface/gradient/stroke/shadow/radius/spacing/type theo mẫu; semantic tokens riêng cho trạng thái lỗi/thắng/thua/warning.
- [ ] Button, icon button, input/select, badge, avatar, dialog/sheet, tabs, toast, skeleton và empty state thống nhất; focus/disabled/loading đầy đủ.
- [ ] Theme toggle thực sự đổi toàn bộ màn, lưu lựa chọn, có lựa chọn theo hệ thống nếu cần; không nháy theme khi reload. Không hard-code theme rải trong component.
- [ ] Giảm chữ: nhãn ngắn, thông tin phụ theo progressive disclosure; dùng font có tiếng Việt và kiểm tra contrast.

### FE-03 — Điều hướng và session

- [ ] URL cho khám phá, room/code, bạn bè/party, leaderboard, history, account, notifications và admin; back/forward/reload/deep link hoạt động.
- [ ] Socket/session nằm trong provider dùng chung; đổi màn/theme không tạo socket thừa hoặc tự rời ván.
- [ ] Guest/account/expired/reconnect có trạng thái rõ; xóa nhãn M1/M2 và chi tiết kỹ thuật khỏi UI sản phẩm.

### FE-04 — Lobby

- [ ] Header, typography hai màu, bento art, CTA coral, nền và hàng phòng khớp mẫu ở cả Dark/Light.
- [ ] Chọn Chess/Caro/Pictionary dẫn thẳng đến chọn chơi nhanh hoặc tạo phòng; thông tin rule/config chỉ mở khi cần.
- [ ] Room row gọn: icon, tên, sức chứa, cờ khóa/password và tham gia; chỉ dữ liệu thật, có loading/empty/offline/error.
- [ ] Đạt gate 95% theo quy trình visual QA; lưu ảnh/diff/checklist và kết quả thực đo.

### FE-05 — Tạo/join/queue

- [ ] Tạo phòng trong dialog/sheet theo bước ngắn: game → tên/public-private/password; advanced settings gấp lại.
- [ ] Nhập mã rồi mới hỏi password khi cần; lỗi sai mã/khóa/phòng đầy/password sai phân biệt, giữ input khi retry. Không đưa password lên URL/log/localStorage.
- [ ] Queue có game/mode/party/thời gian chờ/hủy; không điều hướng trước khi server xác nhận có room.

### FE-06 — Room

- [ ] Mockup room/game/result được dựng theo cùng style trước khi triển khai. Ưu tiên game/ready/clock; member/chat/options thành khu vực phụ hoặc drawer trên mobile.
- [ ] Chỉ host thấy lock/unlock, đặt/đổi/xóa password; dùng hasPassword, không yêu cầu backend trả password/hash. Copy mã/link không kèm password.
- [ ] Mời bạn đã kết bạn từ picker; ready/start/spectator/kick/mute/transfer có quyền/trạng thái rõ ràng.
- [ ] Result nêu outcome/reason/Elo thật, rematch/replay/leave; ABORTED không hiển thị như hòa được tính điểm.

### FE-07 — Game screens

- [ ] Caro: ô dễ chạm, nước cuối/đường thắng/lượt rõ, clock và draw/undo/resign gọn. Không đưa mọi nút phụ lên bàn.
- [ ] Chess: quân nét, chọn ô/legal move/check/promotion, SAN/PGN ở panel phụ; spectator không có nút hành động game.
- [ ] Pictionary: canvas lớn, toolbar gọn/touch tốt, hint/timer/guess/score rõ vai trò, không lộ secret; tránh phải cuộn nhiều để vừa vẽ vừa đoán.
- [ ] Motion có mục đích (hover/pressed/move/turn/result), hỗ trợ prefers-reduced-motion; không ảnh hưởng luật/clock server.

### FE-08 — Social/chat/invite

- [ ] Bạn bè tách tìm kiếm/lời mời/đã kết bạn/block; action ngắn, status online tôn trọng privacy.
- [ ] Room invite có người mời/game/room, hạn dùng, accept/decline; lỗi room khóa/đầy/hết hạn/password xử lý ngay trong luồng.
- [ ] Chat pending/failed/retry/dedup, cursor giữ vị trí cuộn, reaction/report/mute/hide; sidebar desktop và bottom sheet mobile.
- [ ] Badge/inbox đồng bộ sau đọc/accept/decline/đổi account; party luôn hiển thị đúng thành viên và quyền host.

### FE-09–11 — Account/rank/admin

- [ ] Auth/profile dùng form ít bước, validation inline, avatar/settings/đổi mật khẩu và cooldown rõ ràng; các setting hiển thị phải có tác dụng.
- [ ] Rank theo game/mùa, history phân trang theo account, replay timeline/export; skeleton/empty/error đầy đủ.
- [ ] Admin/moderator tách reports/users/catalog/word packs/seasons/audit; tìm kiếm/filter và dialog xác nhận; server vẫn kiểm tra role.

### FE-12–13 — Gate toàn bộ

- [ ] Kiểm tra 375/390/768/1280/1440px và reference viewport; zero horizontal overflow, tap target đủ lớn, keyboard/focus/dialog labels/contrast.
- [ ] E2E guest + account, create/password/lock/invite/friends, ba game, spectator/bot, reconnect, history/admin; không skip test để đạt xanh.
- [ ] Build/lint/test đạt; lưu screenshot Dark/Light và visual diff từng màn. Chỉ đánh Done sau khi có bằng chứng; không tuyên bố đã đạt 95% khi mới viết CSS.

## Thứ tự bàn giao

1. FE-01/02/03/04: assets + theme + shell + lobby chuẩn mẫu; nghiệm thu lobby trước.
2. FE-05/06/07/08: tạo/join/invite → phòng chờ → game → kết quả và social/chat.
3. FE-09/10/11 và FE-12/13: hoàn chỉnh màn phụ, mobile và gate toàn hệ thống.

P3 không tự mở rộng vào đợt này. Tài liệu này thay thế hướng UI xanh lá/card nhiều chữ trong backlog cũ; các task hệ thống độc lập vẫn được giữ.

## Điều chỉnh qua review trực tiếp

- Trang chủ phủ toàn màn hình; dropdown custom Dark/Light.
- Thu gọn header phòng, clock cạnh từng người; giới hạn lượt server; mọi người ready thì tự rematch.
- Chess: board lớn hơn, SVG quân riêng, bỏ tọa độ trong ô; người chơi/clock/actions cạnh chat.
- Quân đã ăn ra hai hông bàn trên desktop, hai dải sát bàn trên mobile; hiệu ứng check/capture, promotion dialog.
- Ảnh game mới người dùng gửi chỉ dùng tham khảo một phần; không áp dụng gate 95% của lobby cho ảnh game này.
