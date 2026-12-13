# Kế hoạch ví xu PayOS và cửa hàng bộ skin theo game

Ngày lập: 12/12/2026. Trạng thái: ĐÃ TRIỂN KHAI (13/12/2026) — schema/migration `20261212120000_payos_wallet_bundles`, module `payments` (PayOS SDK thật + mock khi thiếu khóa ở môi trường không phải production), bundle/quote/purchase/equip theo game, trang `/wallet`, shop theo bộ và kho đồ theo game, admin đơn nạp/bộ. Cần cấu hình 3 khóa PayOS thật + URL webhook HTTPS và deploy migration bằng wrapper trước khi dùng tiền thật; xem `docs/IMPLEMENTATION_STATUS.md`.

Phạm vi khảo sát: checkout `Lab7_DE180406/Lab7`, nhánh `development`. Stack hiện tại: React/Vite, Express, Prisma, Supabase PostgreSQL, Socket.IO.

## 1. Mục tiêu và quyết định sản phẩm

Người chơi nạp VND qua PayOS để nhận xu, dùng xu mua **nguyên bộ skin** của một game. Cửa hàng có nhiều bộ cờ vua, cờ tướng; kho đồ cho phép trang bị cả bộ bằng một thao tác.

| Nội dung | Phương án trong kế hoạch |
|---|---|
| Quy đổi theo yêu cầu | **10.000đ = 80 xu** |
| Phương thức nạp | PayOS, thanh toán chuyển khoản bằng QR/link |
| Sản phẩm shop | Bộ skin, mỗi bộ có giá xu riêng; dừng bán thành phần lẻ |
| Game đợt đầu | Cờ vua (`CHESS`), cờ tướng (`XIANGQI`) |
| Ví | Một số dư xu chung để mua sản phẩm của mọi game |
| Trang bị | Lưu riêng theo game; đổi bộ cờ vua không thay bộ cờ tướng |
| Quyền sở hữu | Mua một lần, dùng lâu dài trên tài khoản |
| Tài khoản | Tài khoản đã đăng ký được nạp/mua; khách được xem trước |

Các lựa chọn sau là đề xuất mặc định, có thể điều chỉnh trước khi code: gói nạp cố định; chưa có thưởng nạp; thời hạn link 15 phút; trang bị cả bộ làm thao tác chính; xu dùng cho vật phẩm, chưa có chuyển xu hoặc rút tiền. Giá bộ, tên bộ và chính sách hoàn thiện bộ ở phần dưới đều là đề xuất.

## 2. Hiện trạng và phần tận dụng lại

| Đã có trong mã nguồn | Hướng sử dụng |
|---|---|
| `Wallet`, `WalletTransaction` | Dùng tiếp một ví và một sổ xu; bổ sung nguồn nạp PayOS |
| `SkinItem`, `OwnedSkin`, `EquippedSkin` | Giữ thành phần bên trong để tái sử dụng trình vẽ và dữ liệu cũ |
| Mua skin bằng transaction, chống số dư âm | Mở rộng thành mua bộ; ghi một lần trừ xu cho cả bộ |
| Admin cấp/thu hồi xu, tặng skin/collection, audit | Thêm quản lý bộ và giao dịch nạp, tận dụng kiểm soát quyền |
| Kho đồ, xem trước, API trang bị nhiều vị trí | Chuyển giao diện chính sang bộ, truyền thêm game |
| Collection mẫu Sakura Dạ Nguyệt gồm 7 thành phần | Chuyển thành bộ cờ vua có định danh riêng |

Các khoảng trống đã xác nhận:

- Chưa có module PayOS, đơn nạp hoặc xử lý webhook thanh toán.
- `collection` hiện là chuỗi tên nhóm; chưa phải sản phẩm có giá, quyền sở hữu và biên nhận riêng.
- Shop đang bán `SkinItem` theo bàn/quân/hiệu ứng/khung.
- `EquippedSkin` đang unique theo `(accountId, category)`, chưa tách game.
- Hook trang bị dùng chung chưa phân biệt game; cờ tướng hiện có giao diện gỗ riêng, cần tích hợp bộ skin và preview đúng bàn 9×10.
- README/kế hoạch P3 cũ còn ghi economy/cosmetic trong roadmap; khi triển khai cần cập nhật tài liệu theo trạng thái thực tế.

## 3. Quy đổi và gói nạp

| Giá thanh toán | Xu nhận | Ghi chú |
|---:|---:|---|
| 10.000đ | 80 xu | Gói nhỏ nhất |
| 20.000đ | 160 xu | |
| 50.000đ | 400 xu | |
| 100.000đ | 800 xu | |
| 200.000đ | 1.600 xu | |
| 500.000đ | 4.000 xu | Gói lớn nhất đợt đầu |

- Công thức cơ sở: `xu = VND / 125`. Với các gói trên, kết quả luôn là số nguyên.
- Frontend chỉ gửi `packageId` và mã chống gửi trùng. Backend tự lấy giá VND và số xu từ cấu hình gói đang mở bán.
- Mỗi đơn lưu bản chụp giá, xu và phiên bản quy đổi lúc tạo. Thay giá gói về sau không làm thay đổi đơn đang chờ.
- VND, giá bộ và số xu dùng số nguyên; có giới hạn số dư phù hợp cột `Int` hiện tại.
- Chưa triển khai nhập số tiền tùy ý hoặc khuyến mãi nạp lần đầu trong đợt đầu.

## 4. Mô hình bộ skin và cửa hàng

Một **bộ skin** là một sản phẩm có `id`, `slug`, `game`, tên, mô tả, độ hiếm, giá xu, ảnh đại diện, trạng thái mở bán và danh sách thành phần.

Một bộ đầy đủ gồm 7 vị trí hiện có:

1. Bàn cờ: mặt bàn, nền và họa tiết.
2. Quân cờ: đủ cả hai phe, không bán từng quân hoặc từng màu.
3. Hiệu ứng di chuyển.
4. Hiệu ứng ăn quân.
5. Âm thanh.
6. Khung bàn.
7. Khung người chơi trong game đó.

Shop hiển thị một thẻ cho mỗi bộ và một giá mua cả bộ. Thành phần chỉ xuất hiện trong phần “Bộ này gồm”; không có nút mua lẻ. Bộ chưa có hiệu ứng đặc biệt dùng preset mặc định đã khai báo cho vị trí đó.

Giá và danh mục minh họa:

| Game | Bộ | Giá đề xuất | Mức nạp tương ứng nếu bắt đầu từ 0 xu |
|---|---|---:|---:|
| Cờ vua | Gỗ Cổ Điển | 160 xu | 20.000đ |
| Cờ vua | Sakura Dạ Nguyệt | 400 xu | 50.000đ |
| Cờ vua | Thiên Hà | 800 xu | 100.000đ |
| Cờ tướng | Mộc Trầm | 160 xu | 20.000đ |
| Cờ tướng | Sơn Hà | 400 xu | 50.000đ |
| Cờ tướng | Đế Vương | 800 xu | 100.000đ |

Đây là danh mục định hướng. Bản đầu nên có ít nhất 2 bộ mỗi game, tận dụng bộ Sakura và bổ sung artwork phù hợp; không coi việc đặt tên trong bảng là đã có asset hoàn chỉnh. Giao diện mặc định của game luôn dùng miễn phí.

Quy tắc mua và trang bị:

- Mua bộ nhận đủ thành phần và quyền sở hữu bộ trong cùng transaction với trừ xu; mua thành công chưa tự thay bộ đang dùng.
- Sau mua có nút “Trang bị cả bộ”. Trang bị không trừ xu và phải xác minh quyền sở hữu, game, các vị trí.
- Đã sở hữu đầy đủ: nút “Đã sở hữu”/“Trang bị”; request mua lại không trừ xu.
- Thiếu xu: hiển thị số xu còn thiếu và nút “Nạp xu”, ghi nhớ bộ đang xem. Nạp xong quay lại để người chơi xác nhận mua.
- Đợt đầu ưu tiên chọn cả bộ; chức năng phối lẻ là phần mở rộng sau. API tương thích dữ liệu cũ vẫn phải kiểm tra game và quyền sở hữu.
- Bộ đã bán giữ cố định danh sách thành phần và trọng số tính giá. Thay nội dung thương mại tạo phiên bản mới; chỉnh lỗi hình ảnh được lưu audit.
- Tắt bán bộ chỉ chặn giao dịch mới, người đã mua tiếp tục sử dụng.

## 5. Trải nghiệm ví, shop và kho đồ

### Ví `/wallet`

- Đầu trang: số dư xu, nút “Nạp xu”, liên kết lịch sử.
- Chọn gói: hiển thị rõ cả số tiền VND và số xu nhận, tỷ lệ 10.000đ = 80 xu.
- Thanh toán: mã đơn, số tiền, số xu, QR/link PayOS, thời gian còn lại, nút mở trang thanh toán và kiểm tra trạng thái.
- Các kết quả: đang tạo, chờ thanh toán, đang xác nhận, thành công, hủy, hết hạn, cần kiểm tra giao dịch.
- Lịch sử tách “Đơn nạp” và “Biến động xu”: đơn chưa trả tiền không tạo dòng cộng xu.
- Mở lại đơn đang chờ sau reload, đóng tab hoặc chuyển thiết bị. Nếu mạng ngắt, giao diện cho tải lại trạng thái từ server.

### Shop `/shop?game=CHESS`

- Bộ lọc chính: **Cờ vua | Cờ tướng**; thêm game khác khi có sản phẩm tương thích.
- Danh sách bộ: ảnh, tên, game, độ hiếm, giá xu, nhãn đã sở hữu/đang dùng.
- Chi tiết: xem trước toàn bộ, thử âm thanh và hiệu ứng, xem thành phần, xác nhận giá và số dư sau mua.
- Preview cờ vua 8×8, cờ tướng 9×10. Hiển thị đúng quân và hai phe của từng game.

### Kho đồ `/shop?view=inventory&game=CHESS`

- Thẻ bộ đã sở hữu, lọc game, nút trang bị cả bộ, nút trở về giao diện mặc định.
- Có vùng “Vật phẩm đã sở hữu trước đây” cho tài khoản có skin lẻ chưa đủ bộ.
- Cờ tướng dùng cùng bộ cho cờ ngửa/cờ úp nếu asset hỗ trợ; quân còn úp luôn giữ hình che, không để artwork làm lộ quân thật.
- Skin không thay đổi luật, hitbox, đồng hồ hoặc sức mạnh. Có giảm chuyển động, tắt âm thanh và mức hiệu ứng phù hợp mobile.
- Giữ chính sách hiển thị theo người xem hiện tại; mở rộng việc thấy skin của đối thủ là phạm vi riêng.

## 6. Luồng PayOS và nguyên tắc cộng xu

```mermaid
sequenceDiagram
    actor U as Người chơi
    participant F as Web
    participant B as Backend
    participant D as Database
    participant P as PayOS
    U->>F: Chọn gói 10.000đ / 80 xu
    F->>B: Tạo đơn bằng packageId + requestId
    B->>D: Lưu đơn và bản chụp 80 xu
    B->>P: Tạo link thanh toán bằng orderCode
    P-->>B: Link / QR
    B-->>F: Thông tin thanh toán
    U->>P: Thanh toán
    P->>B: Webhook có chữ ký
    B->>B: Xác minh và đối chiếu đơn
    B->>D: Transaction: xác nhận + cộng 80 xu + ghi sổ
    B-->>P: 2xx sau khi lưu thành công
    F->>B: Đọc trạng thái đơn và ví
    B-->>F: Thành công, số dư mới
```

Backend dùng SDK Node chính thức `@payos/node`, giữ Client ID/API Key/Checksum Key phía server, tạo link bằng `paymentRequests.create` và xác minh webhook bằng `webhooks.verify`. [Tài liệu SDK PayOS](https://payos.vn/docs/sdks/back-end/node/)

### Tạo đơn

- Tạo bản ghi nội bộ trước khi gọi PayOS. `orderCode` được cấp duy nhất từ database, là số nguyên dương trong miền an toàn của JavaScript; không chỉ dùng `Date.now()`.
- Unique `(accountId, requestId)` và dấu vân tay nội dung: gửi lại cùng thao tác trả cùng đơn; dùng lại mã với gói khác trả lỗi xung đột.
- Không gọi API bên ngoài bên trong database transaction có cơ chế retry.
- Nếu tạo link timeout, tra cứu lại theo cùng `orderCode`; không tự sinh đơn khác. Lưu thông tin để worker khôi phục đơn trạng thái chưa rõ.
- `returnUrl` và `cancelUrl` do server tạo từ origin cho phép. Mô tả chuyển khoản ngắn và tuân thủ giới hạn của kênh ngân hàng.
- Khi lưu kết quả tạo link, cập nhật có điều kiện, không ghi đè trạng thái đã thanh toán nếu webhook đến sớm.

PayOS có API tạo, tra cứu, hủy link; hỗ trợ thời hạn `expiredAt` và trường `paymentLinkId`. Giới hạn mô tả có thể phụ thuộc hình thức liên kết tài khoản. [Tài liệu API PayOS](https://payos.vn/docs/api/)

### Xác nhận và chống cộng trùng

- Không cộng xu từ query của URL trả về, ảnh chuyển khoản hoặc thông báo do frontend gửi lên.
- Xác minh chữ ký trước, sau đó đối chiếu `orderCode`, `paymentLinkId`, tiền tệ VND, số tiền và kết quả thành công. Account nhận xu lấy từ đơn nội bộ.
- Một hàm `settleTopup` dùng chung cho webhook và đối soát server. Ghi trạng thái đơn, tăng số dư và tạo `WalletTransaction(kind=TOPUP)` trong **một transaction**.
- Unique nguồn ghi sổ `payos:topup:<internalOrderId>` và unique liên kết `topupOrderId` bảo đảm mỗi đơn chỉ cộng một lần. Lưu reference ngân hàng để phát hiện giao dịch lặp.
- Dùng cập nhật số dư nguyên tử và giới hạn trên; mua bộ, nạp tiền, admin điều chỉnh cùng tuân thủ cơ chế transaction của ví.
- Webhook lặp hoặc worker chạy đồng thời trả kết quả đã xử lý; không cộng thêm. Đơn `PAID` không bị hạ xuống `PENDING`, `CANCELLED` hoặc `EXPIRED` bởi kết quả đến muộn.
- Webhook có chữ ký hợp lệ nhưng không khớp đơn, sai số tiền hoặc phát hiện trả tiền nhiều lần: lưu sự kiện bền vững và chuyển kiểm tra, không tự cộng thêm xu.
- Sai chữ ký trả lỗi; lỗi DB tạm thời trả 5xx. Chỉ trả 2xx khi đã lưu kết quả hoặc lưu sự kiện cần kiểm tra; không xác nhận thành công rồi bỏ mất dữ liệu.
- Webhook mẫu khi đăng ký URL không được cấp xu; dữ liệu không có đơn nội bộ hợp lệ chỉ được ghi nhận phục vụ xác minh/kiểm tra.

Chữ ký webhook thanh toán dùng HMAC-SHA256 với Checksum Key. Nên dùng trình xác minh của SDK cho đúng định dạng dữ liệu. [Hướng dẫn chữ ký PayOS](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/)

### Đối soát, hủy và tình huống bất thường

- Trạng thái nghiệp vụ nội bộ: `CREATING`, `PENDING`, `PAID`, `CANCELLED`, `EXPIRED`, `FAILED`, `REVIEW_REQUIRED`; lưu thêm trạng thái gốc PayOS và thời điểm cộng xu.
- Worker riêng, tách khỏi vòng tick trận đấu, chạy khoảng 1 phút/lần; lấy các đơn cần đối soát từ DB, phân trang, khóa lease và retry có backoff khi PayOS timeout/429.
- Kiểm tra đơn tạo chưa rõ kết quả, đơn chờ, đơn đã xác nhận nhưng chưa cấp xu; quét lại đơn hủy/hết hạn gần đây trong cửa sổ đề xuất 24 giờ.
- Webhook và công cụ admin vẫn nhận diện được thanh toán đến sau cửa sổ quét; không xóa thông tin đơn sau 24 giờ.
- Hủy trên web gọi backend hủy link; trạng thái có hiệu lực theo kết quả PayOS. Đóng tab không đồng nghĩa hủy đơn.
- Nhận tiền sau khi hết hạn/hủy: tra cứu lại PayOS. Nếu xác nhận đã thanh toán đúng đơn, đủ đúng số tiền và chưa cấp xu thì cấp đúng một lần; có mâu thuẫn thì đưa vào kiểm tra.
- Chuyển thiếu/thừa hoặc chia nhiều lần chuyển: đợt đầu đưa vào kiểm tra; không quy đổi tự do theo số tiền webhook. UI cho biết mã đơn và trạng thái xử lý.
- Admin “Đối soát lại” phải gọi PayOS và đi qua `settleTopup`; không có nút tự đánh dấu đã thanh toán dựa vào ảnh chụp.
- Hoàn tiền ngoại lệ được ghi hồ sơ tham chiếu giao dịch gốc và bút toán điều chỉnh riêng; không sửa/xóa lịch sử, không tạo số dư âm. Chưa tự động chuyển tiền hoàn trong đợt đầu.
- Nút tắt tính năng nạp chỉ chặn tạo đơn mới; webhook và đối soát các đơn đã tạo tiếp tục hoạt động.

## 7. Dữ liệu và giao dịch mua bộ

### Bảng mới/mở rộng dự kiến

| Bảng | Trách nhiệm và ràng buộc chính |
|---|---|
| `TopupPackage` | Gói nạp, giá VND, xu, phiên bản, trạng thái, thứ tự |
| `TopupOrder` | Account, requestId/hash, package snapshot, orderCode unique, paymentLinkId unique nullable, trạng thái, hạn, paidAt, creditedAt, thông tin đối soát |
| `PaymentEvent` | Nguồn/kênh, reference, orderCode, fingerprint, dữ liệu cần thiết đã lọc, kết quả xác minh/xử lý, thời gian; unique chống xử lý sự kiện lặp |
| `SkinBundle` | Game, slug, phiên bản, tên, giá xu, độ hiếm, asset preview, draft/published/hidden |
| `SkinBundleItem` | Bộ → thành phần, category, trọng số; unique `(bundleId, category)`, không gán thành phần sai game |
| `OwnedBundle` | Unique `(accountId, bundleId)`, nguồn PURCHASE/GIFT/LEGACY, ngày nhận |
| `BundlePurchase` | Biên nhận: account, bộ/phiên bản, giá niêm yết, giảm do đã sở hữu, giá trả, thành phần snapshot, requestId/hash và liên kết sổ xu |
| `SkinItem` | Bổ sung game và cờ cho phép bán lẻ; thành phần đợt này không bán lẻ |
| `EquippedSkin` | Bổ sung game, đổi unique thành `(accountId, game, category)` |
| `WalletTransaction` | Thêm liên kết nguồn nạp/mua bộ có unique; giữ giao dịch cũ và `balanceAfter` |

`orderCode` nên lưu `BigInt`, cấp từ sequence DB và kiểm tra giới hạn trước khi chuyển sang number cho SDK; API nội bộ serialize ID này thành chuỗi. Tiền VND và xu vẫn là số nguyên trong giới hạn đã định. Bổ sung index theo account/ngày, trạng thái/lần đối soát kế tiếp và game/trạng thái bộ.

### Mua bộ phải nguyên tử

1. Server tạo báo giá theo tài khoản, bộ/phiên bản, quyền sở hữu hiện tại; báo giá có hạn đề xuất 5 phút.
2. Người chơi xác nhận bằng `quoteId`/token báo giá và `requestId`; không gửi giá tự đặt.
3. Trong transaction: kiểm tra bộ còn bán, báo giá hợp lệ, sở hữu và số dư; nếu giá/quyền sở hữu đổi thì yêu cầu báo giá mới.
4. Trừ xu có điều kiện `balance >= price`; ghi biên nhận, quyền sở hữu bộ, thành phần còn thiếu và một bút toán `BUNDLE_PURCHASE`.
5. Lỗi bất kỳ bước nào rollback tất cả. Retry cùng request trả biên nhận cũ; hai request đồng thời mua cùng bộ chỉ trừ một lần.

Thành phần cấp qua bộ có nguồn tham chiếu biên nhận; không ghi thêm 7 lần chi xu. Nếu vẫn giữ `OwnedSkin.paid` cho tương thích thì thành phần cấp mới từ bộ ghi 0, giá thực trả nằm ở biên nhận bộ và sổ ví; không sửa số tiền skin lẻ đã mua trước đây.

## 8. Chuyển dữ liệu skin lẻ hiện có

- Chuyển bằng migration bổ sung và script idempotent có chế độ dry-run; giữ nguyên ví, sổ giao dịch, ownership và tài sản đã mua.
- Ánh xạ 7 slug Sakura hiện có vào một bộ `CHESS` bằng danh sách kiểm soát; không gom tất cả sản phẩm chỉ vì trùng chuỗi `collection`.
- Những skin chưa rõ game cần được kiểm kê, không tự gán hàng loạt. Thành phần Sakura dùng cho cờ vua được đánh dấu `CHESS`; cấu hình mặc định của game khác được xác định riêng.
- Người đã có đủ thành phần được backfill `OwnedBundle(source=LEGACY)` miễn phí.
- Người mới chỉ có một phần: vẫn dùng vật phẩm cũ; shop hiển thị “Hoàn thiện bộ” và giá phần còn thiếu.
- Đề xuất đơn giản cho bộ 7 phần có trọng số bằng nhau: `giá hoàn thiện = ceil(giá bộ × số phần thiếu / 7)`. Với bộ 400 xu, còn thiếu 3 phần thì trả 172 xu. Mua vẫn nhận quyền sở hữu nguyên bộ, không mở lại bán lẻ.
- Trọng số được lưu cố định trong phiên bản bộ; báo giá thực tế do backend tính và hiển thị trước khi xác nhận. Không tự động hoàn xu cho giao dịch cũ.
- Với bộ cũ được chia sẻ giữa nhiều game, cần quyết định ánh xạ rõ trước migration; không sao chép quyền sở hữu sang sản phẩm mới chỉ theo tên.
- Nâng trang bị cũ sang loadout game tương ứng; dùng danh sách ánh xạ đã kiểm kê. Giữ dữ liệu gốc phục vụ khôi phục.
- Chặn API mua lẻ cũ ở backend sau chuyển đổi; chỉ ẩn nút trên UI là chưa đủ. API equip/loadout tương thích vẫn kiểm tra game.
- Đồng bộ admin tặng collection thành tặng `bundleId`, cập nhật đủ ownership bộ và thành phần trong một transaction, bỏ qua món đã có.

## 9. API, quản trị và ranh giới module

Các đường dẫn dưới đây là đề xuất và có prefix `/api` như hệ thống hiện hành:

| Nhóm | API đề xuất |
|---|---|
| Ví | `GET /wallet`, `GET /wallet/transactions` |
| Gói và đơn nạp | `GET /payments/packages`, `POST /payments/topups`, `GET /payments/topups`, `GET /payments/topups/:id`, `POST /payments/topups/:id/cancel` |
| Webhook server | `POST /payments/payos/webhook` |
| Shop bộ | `GET /cosmetics/bundles?game=CHESS`, `GET /cosmetics/bundles/:id`, `POST /cosmetics/bundles/:id/quote`, `POST /cosmetics/bundles/:id/purchase` |
| Kho/trang bị | Mở rộng `GET /cosmetics/inventory?game=...`, `PUT /cosmetics/loadout` nhận game và bundleId hoặc danh sách vị trí hợp lệ |
| Admin | CRUD gói nạp/bộ; danh sách và chi tiết đơn nạp; đối soát lại; tặng bộ; thống kê tiền nạp và xu |

- Module `payments` xử lý vòng đời đơn và adapter PayOS; module `wallet` gom thao tác tăng/giảm số dư và ghi sổ; `cosmetics` quản lý bộ, kho và trang bị. Admin gọi chung service nghiệp vụ.
- Tái sử dụng `serialTransaction` hiện có, bổ sung ràng buộc DB; không chỉ dựa vào khóa trong RAM.
- API đọc đơn nạp kiểm tra chủ tài khoản; admin có quyền riêng. Moderator không được cấu hình giá hoặc cấp xu.
- Webhook không dùng đăng nhập người chơi; áp dụng xác minh PayOS, kiểm tra schema và giới hạn body riêng. Các API tạo đơn có rate limit và giới hạn số đơn chờ trên tài khoản.
- Giữ API ví cũ làm lớp tương thích nếu frontend cũ còn dùng; cả hai đọc cùng sổ ví.
- Thống kê VND nạp lấy từ đơn thanh toán hợp lệ; thống kê xu cấp, xu chi, quà admin lấy từ sổ xu. Không quy đổi quà admin thành doanh thu tiền thật.
- Log mã đơn, trạng thái và lỗi; không ghi secrets, token hoặc toàn bộ thông tin tài khoản ngân hàng vào log. Lưu event thanh toán theo nhu cầu đối soát và phân quyền truy cập.

Cấu hình server dự kiến: `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`, origin web/API công khai, `PAYOS_TOPUPS_ENABLED`, `PAYOS_TOPUP_EXPIRES_MINUTES`. Ví dụ `.env.example` chỉ chứa placeholder. Mock adapter chỉ được chạy trong test/development và không thể bật trên production.

## 10. Thứ tự triển khai và tiêu chí hoàn thành

Ước lượng cho một lập trình viên đã quen dự án: **8–12 ngày làm việc**, chưa tính sản xuất toàn bộ artwork/âm thanh mới hoặc thời gian thiết lập tài khoản PayOS. Có thể chia hai mốc bàn giao: nạp vào ví trước, shop bộ theo game sau.

| Giai đoạn | Công việc | Tiêu chí bàn giao |
|---|---|---|
| P0 — Chốt dữ liệu và schema | Kiểm kê skin/ownership hiện có, khóa gói nạp và chính sách hoàn thiện bộ, migration bổ sung, contracts | Dry-run có số liệu; schema không làm mất dữ liệu; đơn/bộ/ownership có ràng buộc cần thiết |
| P1 — Ví và PayOS | Service sổ ví, adapter PayOS, tạo/tra cứu/hủy đơn, webhook, đối soát | Nạp 10.000đ ghi đúng một lần +80 xu; thử gửi lặp và restart vẫn đúng |
| P2 — Bộ và trang bị theo game | Bundle, báo giá/mua, chuyển Sakura, loadout theo game, tích hợp cờ tướng | Mua một bộ nhận đủ 7 phần; trang bị CHESS/XIANGQI độc lập |
| P3 — Giao diện người chơi | Trang ví, QR/link, lịch sử, shop bộ, preview, kho, luồng thiếu xu | Nạp → xác nhận → mua → trang bị trên desktop/mobile hoàn chỉnh |
| P4 — Admin và vận hành | Quản lý bộ/gói/đơn, đối soát, tặng bộ, audit, thống kê | Admin truy được nguồn mỗi lần cộng/trừ; ẩn bộ không thu hồi đồ đã mua |
| P5 — Kiểm chứng và phát hành | Kiểm thử tiền tệ/đồng thời, migration thử, kiểm chứng PayOS, tài liệu | Các tiêu chí tài chính dưới đây đạt; migration triển khai theo quy trình dự án |

Các vị trí mã nguồn sẽ tác động khi triển khai:

- `apps/server/prisma/schema.prisma` và migration PostgreSQL bổ sung.
- `apps/server/src/modules/payments/`, `modules/wallet/` mới; đăng ký module và worker riêng.
- `apps/server/src/modules/cosmetics/`, `modules/admin/` và các API liên quan.
- `packages/contracts/cosmetics.d.ts`, thêm contracts thanh toán/ví.
- `apps/client/src/features/cosmetics/`, feature ví mới, routes và điều hướng số dư.
- Hook cosmetics, preview và renderer cờ vua/cờ tướng; query cache có game trong key.
- Tests server/client/E2E, `.env.example`, README và tài liệu trạng thái triển khai.

## 11. Kiểm thử bắt buộc khi triển khai

- [ ] Gói 10.000đ nhận 80 xu; các gói còn lại đúng bảng; client sửa giá/xu không có hiệu lực.
- [ ] Reload, timeout tạo link, gửi lặp request đều dùng đúng đơn; không có đơn ngoài hệ thống không thể truy vết.
- [ ] Redirect giả, sai chữ ký, sai tiền tệ, sai số tiền, sai paymentLinkId không tự cộng xu.
- [ ] Webhook gửi 10 lần, 2 webhook đồng thời và worker cùng xử lý chỉ tạo một lần cộng xu.
- [ ] Crash/lỗi DB giữa các bước không để đơn đã trả tiền bị mất xu hoặc cộng xu không có sổ; đối soát khôi phục sau restart.
- [ ] Hủy/hết hạn rồi nhận thanh toán muộn; trả thiếu/thừa; trả tiền lặp; webhook xác minh URL được xử lý đúng chính sách.
- [ ] Nạp, mua bộ và admin điều chỉnh đồng thời: số dư bằng tổng bút toán; không âm hoặc tràn giới hạn.
- [ ] Mua lại bộ đã sở hữu, hai request mua cùng bộ, bộ bị tắt hoặc đổi giá giữa lúc xem và mua không gây thu sai.
- [ ] Thiếu xu không được cấp đồ; lỗi cấp một thành phần rollback toàn bộ việc mua.
- [ ] Quyền sở hữu cũ và hoàn thiện bộ đúng giá; chạy script chuyển đổi hai lần không tạo quà/xu trùng.
- [ ] CHESS không trang bị asset XIANGQI; đổi bộ game này không ảnh hưởng game kia; cờ úp không lộ quân.
- [ ] Người chơi không đọc được đơn nạp của tài khoản khác; guest/moderator không dùng chức năng admin.
- [ ] Hoàn chỉnh luồng ở desktop/mobile, sáng/tối, thao tác bàn phím, giảm chuyển động và tắt âm thanh.
- [ ] Bộ đã ẩn vẫn dùng được, quà admin ghi đúng nguồn và không tăng doanh thu VND.

Kiểm thử tự động dùng adapter mô phỏng, SQLite hiện có cho logic phổ thông và **PostgreSQL phát triển riêng** cho transaction đồng thời/unique/BigInt/migration. Không lấy kết quả SQLite làm bằng chứng đầy đủ cho hành vi đồng thời trên PostgreSQL; không chạy suite lên Supabase thật.

Theo tài liệu PayOS hiện tại, chưa có sandbox/staging riêng. Bước kiểm chứng end-to-end với PayOS dùng giao dịch giá trị nhỏ trên môi trường thực tế; thực hiện sau khi mock và database test đạt. [Môi trường kiểm thử PayOS](https://payos.vn/docs/moi-truong-test/)

Trước phát hành, chuẩn bị kênh PayOS, ba khóa phía server, URL webhook HTTPS công khai và cấu hình return/cancel theo domain triển khai. Review migration, sao lưu dữ liệu và triển khai theo quy trình Code First của dự án; không reset hoặc `db push` cloud. Khi tạm ngừng phát hành, chặn tạo đơn mới và giữ hoạt động xử lý các khoản đã thanh toán.
