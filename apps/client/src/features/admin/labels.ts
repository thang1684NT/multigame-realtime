/** Vietnamese labels for codes shown in the admin area. Unknown codes fall back to the raw value. */
const pick = (table: Record<string, string>) => (code: string | null | undefined) =>
  code ? (table[code] ?? code) : '—'

export const roleLabel = pick({
  ADMIN: 'Quản trị viên',
  MODERATOR: 'Điều hành viên',
  PLAYER: 'Người chơi'
})

export const gameLabel = pick({ CHESS: 'Cờ vua', CARO: 'Caro', PICTIONARY: 'Vẽ đoán chữ', XIANGQI: 'Cờ tướng', UNO: 'MỘT!', MEONO: 'Mèo Nổ' })

export const modeLabel = pick({ CASUAL: 'Giải trí', RANKED: 'Xếp hạng' })

export const matchStatusLabel = pick({
  IN_GAME: 'Đang diễn ra',
  FINISHED: 'Hoàn tất',
  ABORTED: 'Đã hủy'
})

export const roomStatusLabel = pick({ WAITING: 'Đang chờ', PLAYING: 'Đang chơi' })

export const reportStatusLabel = pick({
  OPEN: 'Chờ xử lý',
  REVIEWED: 'Đang xem xét',
  ACTIONED: 'Đã xử lý',
  DISMISSED: 'Đã bỏ qua'
})

export const appealStatusLabel = pick({
  PENDING: 'Chờ xử lý',
  ACCEPTED: 'Đã chấp nhận',
  REJECTED: 'Đã từ chối'
})

export const walletKindLabel = pick({
  PURCHASE: 'Mua skin',
  ADMIN_ADJUSTMENT: 'Điều chỉnh Vàng',
  SKIN_GIFT: 'Tặng skin',
  TOPUP: 'Nạp Vàng',
  BUNDLE_PURCHASE: 'Mua bộ skin',
  EXCHANGE_TO_XU: 'Đổi Vàng sang Xu'
})

export const xuKindLabel = pick({
  NEWBIE_GRANT: 'Quà tân thủ',
  DAILY_GRANT: 'Điểm danh hằng ngày',
  EXCHANGE_IN: 'Đổi từ Vàng',
  STAKE_HOLD: 'Đặt Xu',
  STAKE_WIN: 'Thắng Xu',
  STAKE_REFUND: 'Hoàn Xu',
  SKIN_PURCHASE_XU: 'Mua skin bằng Xu',
  ADMIN_ADJUSTMENT: 'Điều chỉnh Xu'
})

export const auditActionLabel = pick({
  ADMIN_ENV_CREATE: 'Tạo admin từ cấu hình',
  ADMIN_ENV_UPDATE: 'Đồng bộ admin từ cấu hình',
  USER_CREATE: 'Tạo tài khoản',
  USER_PROFILE: 'Sửa hồ sơ',
  USER_ROLE: 'Đổi vai trò',
  USER_BAN: 'Khóa/mở khóa tài khoản',
  ANNOUNCEMENT_CREATE: 'Tạo thông báo hệ thống',
  ANNOUNCEMENT_END: 'Kết thúc thông báo hệ thống',
  MAINTENANCE_ON: 'Bật chế độ bảo trì',
  MAINTENANCE_OFF: 'Tắt chế độ bảo trì',
  BAN_APPEAL_CREATE: 'Gửi kháng cáo khóa',
  BAN_APPEAL_ACCEPT: 'Chấp nhận kháng cáo',
  BAN_APPEAL_REJECT: 'Từ chối kháng cáo',
  ADMIN_STEP_UP_FAILED: 'Nhập sai mật khẩu xác nhận',
  USER_REVOKE: 'Thu hồi phiên',
  BAN: 'Khóa tài khoản',
  UNBAN: 'Mở khóa tài khoản',
  REPORT_REVIEW: 'Xử lý báo cáo',
  HIDE_CHAT: 'Ẩn tin nhắn',
  GAME_CATALOG_UPDATE: 'Cập nhật danh sách game',
  WORD_PACK_UPDATE: 'Cập nhật bộ từ',
  CHAT_FILTER_UPDATE: 'Cập nhật từ cấm',
  SEASON_CREATE: 'Tạo mùa giải',
  SEASON_UPDATE: 'Sửa mùa giải',
  SKIN_GIFT: 'Tặng skin',
  SKIN_CREATE: 'Tạo skin',
  SKIN_UPDATE: 'Sửa skin',
  WALLET_ADJUST: 'Điều chỉnh Vàng',
  SKIN_ASSET_UPLOAD: 'Tải ảnh skin',
  USER_PASSWORD_RESET: 'Đặt lại mật khẩu',
  ROOM_KICK: 'Mời khỏi phòng',
  ROOM_CLOSE: 'Đóng phòng',
  EXPORT: 'Xuất CSV'
})

export const statsSectionLabel = pick({
  counters: 'chỉ số tổng',
  period: 'số liệu trong kỳ',
  series: 'biểu đồ theo ngày',
  recentUsers: 'người dùng mới nhất',
  recentAudit: 'nhật ký gần đây',
  activity: 'người chơi hoạt động'
})

export const matchReasonLabel = pick({
  CHECKMATE: 'Chiếu hết',
  STALEMATE: 'Hết nước đi (hòa)',
  REPETITION: 'Lặp lại thế cờ ba lần (hòa)',
  INSUFFICIENT_MATERIAL: 'Không đủ quân chiếu hết (hòa)',
  FIFTY_MOVE: 'Luật 50 nước (hòa)',
  AGREEMENT: 'Hai bên đồng ý hòa',
  RESIGN: 'Đầu hàng',
  TIMEOUT: 'Hết giờ',
  DISCONNECT: 'Mất kết nối',
  LEFT_ROOM: 'Rời phòng',
  PLAYER_LEFT: 'Người chơi rời ván',
  KICKED: 'Bị chủ phòng mời ra',
  ADMIN_KICK: 'Quản trị viên mời người chơi ra',
  ADMIN_CLOSED: 'Quản trị viên đóng phòng',
  SERVER_RESTART: 'Máy chủ khởi động lại',
  BOARD_FULL: 'Hết ô trống (hòa)',
  FIVE_IN_A_ROW: 'Đủ 5 quân liên tiếp',
  ROUNDS_COMPLETE: 'Hoàn tất các lượt vẽ'
})
