# Hiệu chỉnh sức mạnh bot cờ tướng

Hiện tại `botElo` 500–3000 là nhãn mục tiêu của policy trong `xiangqi-bots.service.ts`, chưa phải Elo được đo bằng tập đấu lớn. `XiangqiRating.rating` là điểm thay đổi theo kết quả Ranked; `BotProfile.engineElo` cố định policy sức mạnh. Cần đo OPEN và HIDDEN độc lập trước khi công bố độ chính xác của nhãn.

## Tập đấu và metadata

Chạy ở môi trường local/offline, không dùng hàng đợi người thật hoặc ghi kết quả vào database sản phẩm. Dùng executable/NNUE đúng tag và SHA-256 trong [XIANGQI.md](XIANGQI.md). Ghi commit ứng dụng, OS/CPU, Node version, hash executable/NNUE, policy, `Threads=1`, `Hash=32`, đồng hồ 20+0 và giới hạn 60 giây/nước.

Mỗi cặp mức sức mạnh đấu số ván chẵn, đổi màu cho từng cặp. OPEN dùng một bộ khai cuộc hợp lệ cố định, có phiên bản. HIDDEN dùng cùng deck cho hai ván đổi màu; lưu deck/seed vào artifact offline riêng, không dùng artifact đó làm replay công khai. Phải lưu cả FEN theo thông tin mỗi engine được phép biết, nước đi đã chọn, đồng hồ, kết quả/lý do và lỗi process. Không cho engine thấy danh tính quân úp chưa mở hoặc capture của đối thủ mà nó không được biết.

Thực hiện ít nhất 200 ván cho mỗi mức với các mức liền kề, rồi tăng tập đấu khi khoảng tin cậy còn rộng. Có một baseline cố định để nối các lần chạy. Tự đấu chỉ đo sức mạnh tương đối; để gắn nhãn Elo cho người chơi cần tập đối chiếu độc lập có Elo đáng tin cậy.

## Ước lượng và điều kiện nghiệm thu

1. Tính điểm kỳ vọng quan sát: `p = (thắng + 0.5 × hòa) / tổng số ván`. Báo số ván, thắng/hòa/thua, tỉ lệ thắng theo màu và lỗi/timeout riêng.
2. Với `0 < p < 1`, chênh lệch tham khảo là `Δ = 400 × log10(p / (1 − p))`. Không báo vô cực khi toàn thắng/toàn thua; tăng tập đấu và dùng khoảng tin cậy.
3. Fit mô hình Bradley–Terry hoặc logistic trên toàn bộ cặp đấu, cố định baseline; bootstrap theo **cặp khai cuộc/deck đổi màu** để lấy khoảng tin cậy 95%. Giữ tập khai cuộc/deck khác để kiểm tra sau fit.
4. Kiểm tra xu hướng tăng sức mạnh theo mức, thiên lệch màu và chi phí p50/p95. Lỗi engine/nước bị server từ chối phải được điều tra; không bỏ các ván lỗi khỏi báo cáo mà không ghi lý do.
5. Điều chỉnh search budget, xác suất random và MultiPV/tolerance trong một thay đổi có phiên bản. Chạy lại tập kiểm tra độc lập trước khi đổi nhãn hoặc dữ liệu khởi tạo bot mới. Không ghi đè Elo bot đang hoạt động hoặc lịch sử người chơi để phù hợp mục tiêu.

UCI `go movetime` phụ thuộc lịch CPU nên cùng seed không bảo đảm engine trả cùng nước. Khả năng tái lập cần metadata và nhật ký nước đi/FEN đầy đủ; nếu cần so sánh bit-for-bit, tạo harness dùng fixed nodes/depth và RNG có seed riêng. Khi đó báo rõ đó là phép đo policy offline, chưa tương đương trải nghiệm `movetime` thực tế.

## Kiểm tra tích hợp hiện có

```powershell
. .\scripts\local-env.ps1
npm.cmd run bot:setup:xiangqi
npm.cmd exec -w server -- vitest run src/tests/xiangqi-engines.test.ts
```

Ca test này chạy bốn nước từ mỗi engine và kiểm tra legality, có tình huống bắt quân úp để kiểm tra pool FEN. Đây là smoke test giao thức/luật, không là kết quả calibration. Chưa có báo cáo tập đấu lớn hoặc công bố Elo đo được trong bản triển khai hiện tại.
