# BE — Kiểm tra và bổ sung phòng, mật khẩu, bạn bè và lời mời

> Phạm vi người dùng yêu cầu: kiểm tra chức năng đã có; phần thiếu thì triển khai. Không coi có nút FE hoặc có một notification là hoàn thành luồng.

## Kết quả kiểm tra ban đầu

| Chức năng | Thực tế trước đợt này | Phần cần bổ sung |
|---|---|---|
| Khóa phòng | Có settings.locked và kiểm tra khi join | Event host lock/unlock riêng, dùng được khi đang chơi, không cần đổi game config |
| Password | Có lúc create, scrypt có salt, kiểm tra join | Đổi/xóa password, cờ hasPassword an toàn và rate limit thử password |
| Kết bạn | Có search/request/recipient accept/remove/block | Decline rõ ràng, xử lý tranh chấp accept/block, notification sau chấp nhận |
| Mời bạn vào room | Có room:invite, kiểm tra friendship ACCEPTED, lưu notification với code | Invitation có trạng thái/hạn dùng/list/accept/decline/retry và phản hồi realtime |
| Admission | Có capacity/status/lock/password/spectator và grace reconnect | Áp dụng block vào join/invite, không cho lời mời vượt lock/password hoặc chen vào ván |
| History/party index | Đã có migration thứ 5, quan hệ/index và 2 regression test volume lớn | Ghi lại trạng thái đúng trong backlog; FE history cursor vẫn là task tích hợp |

## Board BE

| ID | Task | Ưu tiên | Trạng thái |
|---|---|---|---|
| BE-01 | Audit chức năng hiện hữu và hợp đồng với FE | A | Đã audit và kiểm thử |
| BE-02 | Host lock/password event, hasPassword và giới hạn join | A | Đã triển khai; room-social integration đạt |
| BE-03 | Friendship decline/CAS/notification | A | Đã triển khai; room-social integration đạt |
| BE-04 | RoomInvite Code First + list/accept/decline/expiry/retry | A | Đã triển khai; room-social integration đạt |
| BE-05 | Admission block/role/reconnect/capacity/secret checks | A | Đã triển khai; room-social integration đạt |
| BE-06 | Integration tests + migration/cloud/build/lint checks | A | Đạt; 6 migration up-to-date, PostgreSQL/Redis connected |
| BE-07 | FE nối dialog security/invite/friend và E2E trực quan | A | FE đã nối; social browser QA còn thiếu |
| BE-08 | Durable game action/retry protocol, khôi phục Ranked | B | TODO — SYS-02/03 |
| BE-09 | Matchmaking fairness/party cancel/bot worker/load/ops | B | TODO — SYS-04/05/06 |
| BE-10 | Retention và cleanup theo chính sách đã chốt | B | TODO — SYS-07 |

## Quy tắc nghiệm thu

- Chỉ host đặt/đổi/xóa password hoặc lock/unlock. Hash/password không xuất hiện trong room DTO, lobby, notification, invite hoặc log.
- Lock chặn thành viên mới, kể cả có invite; reconnect của thành viên giữ chỗ vẫn được khôi phục. Password và lock độc lập.
- Friend request không tự accept; chỉ recipient accept/decline. Người bị block không tự gỡ block; xử lý đồng thời phải có guard trạng thái.
- Người gửi room invite phải là account đã đăng ký, là người chơi hiện tại trong phòng và đã kết bạn với recipient. Recipient chỉ được xử lý invite của mình.
- Lời mời có hạn dùng; phòng đóng/đổi ID, sender rời phòng, block/unfriend hoặc hết chỗ làm admission không hợp lệ. Invite không chứa hoặc bỏ qua password.
- Accept thành công mới trả room DTO đã lọc. Retry sau mất ack không nhân đôi membership; không tự rời ván đang chơi để nhận invite.
- Notification và invitation là hai dữ liệu liên quan; đọc notification không tự accept. Backend cung cấp trạng thái rõ để FE mới hiển thị.
- Test host/non-host/outsider/spectator, password sai/đúng/đổi/xóa, lock/reconnect, accept/decline/expire/block/full và retry. Migration Code First review trước deploy, không reset cloud.

## Giới hạn còn lại

Một backend, queue RAM/snapshot và chính sách Ranked restart hiện tại chưa thay đổi trong đợt phòng/social. FE mới đã triển khai; xem UI_UPDATE_STATUS.md. Bộ regression hiện tại 58 server + 11 client và 5 E2E đạt. Gate visual 95% chưa được đo.
