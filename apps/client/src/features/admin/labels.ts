/** Vietnamese labels for codes shown in the admin area. Unknown codes fall back to the raw value. */
const pick = (table: Record<string, string>) => (code: string | null | undefined) =>
  code ? (table[code] ?? code) : '—'

export const roleLabel = pick({
  ADMIN: 'Quản trị viên',
  MODERATOR: 'Điều hành viên',
  PLAYER: 'Người chơi'
})

export const gameLabel = pick({ CHESS: 'Cờ vua', CARO: 'Caro', PICTIONARY: 'Vẽ đoán chữ' })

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

export const walletKindLabel = pick({
  PURCHASE: 'Mua skin',
  ADMIN_ADJUSTMENT: 'Điều chỉnh xu',
  SKIN_GIFT: 'Tặng skin'
})

export const auditActionLabel = pick({
  ADMIN_ENV_CREATE: 'Tạo admin từ cấu hình',
  ADMIN_ENV_UPDATE: 'Đồng bộ admin từ cấu hình',
  USER_CREATE: 'Tạo tài khoản',
  USER_PROFILE: 'Sửa hồ sơ',
  USER_ROLE: 'Đổi vai trò',
  USER_BAN: 'Khóa/mở khóa tài khoản',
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
  WALLET_ADJUST: 'Điều chỉnh xu',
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
