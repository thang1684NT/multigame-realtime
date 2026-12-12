# Bố cục trận Cờ Tướng theo Chess

Desktop dùng hai thẻ kỳ thủ hai hông bàn; quân đã ăn ở dưới thẻ tương ứng. Cột phải gồm tỉ số, thông số trận, hòa/đầu hàng, chat/nước đi/người xem và tùy chỉnh. UI vẫn dùng gỗ, giấy ngà, đỏ son và đồng cổ của Cờ Tướng.

Ở tablet/mobile, đối thủ nằm trên bàn và mình nằm dưới. Bàn luôn chính diện 9×10; đổi hướng chỉ đảo tọa độ.

## Ảnh

- Desktop 1366×768: [Cờ ngửa tối](open-dark-1366x768.png), [Cờ ngửa sáng](open-light-1366x768.png), [Cờ úp tối](hidden-dark-1366x768.png), [Cờ úp sáng](hidden-light-1366x768.png).
- Desktop 1366×900: [tối](hidden-dark-1366x900.png), [sáng](hidden-light-1366x900.png).
- Tablet 768×1024: [tối](hidden-dark-768x1024.png), [sáng](hidden-light-768x1024.png).
- Mobile 375×812: [tối](hidden-dark-375x812.png), [sáng](hidden-light-375x812.png).
- Kết quả hòa: [Cờ ngửa](open-result-desktop.png), [Cờ úp](hidden-result-desktop.png).

## Kiểm chứng

Đạt 32/32 tổ hợp OPEN/HIDDEN × hai theme × tám kích thước, ghi ở [layout-results.json](layout-results.json). Có kiểm tra vị trí hai thẻ/bàn/sidebar, thứ tự thao tác trước chat, footer thẳng hàng với bàn, bàn chính diện, 90 giao điểm, bàn phím cho ba tab và luồng hòa. Không cuộn ngang ở mọi kích thước; bố cục mặc định không cuộn dọc ở 1366×768, 1366×900 và 1920×1080; không lỗi JavaScript.

Các luồng bot OPEN/HIDDEN, reconnect, capture riêng tư, khán giả, chat, đầu hàng và Ranked được báo tại [interaction-results.json](../xiangqi-ui-review/interaction-results.json) và [ranked-results.json](../xiangqi-ui-review/ranked-results.json). Full E2E cũ chưa chạy lại; giới hạn và kết quả build/test ở [IMPLEMENTATION_STATUS.md](../../docs/IMPLEMENTATION_STATUS.md).
