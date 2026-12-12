# Cờ Tướng: thông báo nước đi và bỏ thanh đen

- Bỏ lớp bóng cứng 10px dưới khung Hoàng Mộc, giữ bóng mềm.
- Banner theo quân bị ăn: ĂN TỐT, ĂN SĨ, ĂN TƯỢNG, ĂN MÃ, ĂN XE, ĂN PHÁO.
- Quân úp chưa lật ghi ĂN QUÂN ÚP, không đưa danh tính riêng vào banner hoặc hai nửa quân bị chém.
- Chiếu không ăn quân hiện CHIẾU TƯỚNG và vòng sáng quanh tướng. Vừa ăn vừa chiếu hiện hai dòng; chiếu hết giữ hiệu ứng riêng.
- Banner nước thường tồn tại 1,5 giây; reduced motion giữ chữ tĩnh, ẩn chém/tia lửa/vòng sáng.

[Kết quả](results.json): **11/11 tình huống đạt**, mỗi tình huống có hai người chơi và khán giả. Sáu loại quân, quân úp chưa lật/đã lật, chiếu không ăn, vừa ăn vừa chiếu và chiếu hết đều dùng nước hợp lệ qua engine/socket thật trên máy chủ QA SQLite riêng. Có góc đỏ/đen, desktop tối và mobile 375px sáng với reduced motion. Đã xác nhận banner hết hạn, reload không phát lại, giữ privacy và không tràn ngang/lỗi JavaScript. Client effects 4/4, lint và client production build đạt.

| Minh họa | Desktop | Mobile 375px, reduced motion |
|---|---|---|
| Ăn Tốt | [Ảnh](p-desktop.png) | [Ảnh](p-375-reduced.png) |
| Ăn Sĩ | [Ảnh](a-desktop.png) | [Ảnh](a-375-reduced.png) |
| Ăn quân úp | [Ảnh](hidden-desktop.png) | [Ảnh](hidden-375-reduced.png) |
| Chiếu tướng | [Ảnh](check-desktop.png) | [Ảnh](check-375-reduced.png) |
| Vừa ăn vừa chiếu | [Ảnh](capture_check-desktop.png) | [Ảnh](capture_check-375-reduced.png) |
| Chiếu hết | [Ảnh](mate-desktop.png) | [Ảnh](mate-375-reduced.png) |

Thế cờ dựng riêng cho QA; không phải trận đấu đầy đủ và không thêm fixture vào ứng dụng. Script local `.cache/qa/xiangqi-notices-server.ts` và `.cache/qa/xiangqi-notices-review.mjs`, cổng 3012/5182, SQLite `xiangqi-finish.db`. Browser/cache/artifact trên ổ D. Lượt kiểm tra trước dùng banner chung “ĂN QUÂN” lưu tại `artifacts/xiangqi-capture-title/`.
