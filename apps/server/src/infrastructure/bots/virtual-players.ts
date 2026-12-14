/**
 * Virtual opponents are presented as regular players: neutral Vietnamese
 * handles, no engine or "bot" wording, and a plausible ranked history.
 * Names are derived from the profile id so every surface shows the same one.
 */
const VIRTUAL_NAMES = [
  'An Nhiên', 'Bảo Long', 'Cẩm Tú', 'Đức Huy', 'Gia Hân', 'Hải Đăng',
  'Khánh Linh', 'Minh Quân', 'Ngọc Mai', 'Phúc Thịnh', 'Quốc Bảo',
  'Thanh Trúc', 'Tuấn Kiệt', 'Vân Anh', 'Xuân Trường', 'Yến Nhi',
  'Hữu Phước', 'Kim Ngân', 'Lâm Viên', 'Mộc Miên', 'Nhật Nam', 'Thiên Phú'
] as const

function hash(seed: string) {
  let value = 0x811c9dc5
  for (let index = 0; index < seed.length; index++) {
    value ^= seed.charCodeAt(index)
    value = Math.imul(value, 0x01000193) >>> 0
  }
  return value
}

/** Engine profiles are seeded as `<family>-<elo>`; keep one stable name per profile. */
function nameIndex(botId: string) {
  const suffix = /-(\d+)$/.exec(botId)
  const elo = suffix ? Number(suffix[1]) : Number.NaN
  const step = Number.isFinite(elo) ? Math.round((elo - 500) / 250) : -1
  if (step >= 0 && step < 11) {
    if (botId.startsWith('abjchess')) return 11 + step
    return step
  }
  return hash(botId) % VIRTUAL_NAMES.length
}

export function virtualPlayerName(botId: string) {
  return VIRTUAL_NAMES[nameIndex(botId)]
}

/** Deterministic match count that grows with rating, so a ranked history looks credible. */
export function virtualRankedPlayed(botId: string, rating: number) {
  const base = Math.max(18, Math.round((rating - 350) / 10))
  return base + (hash(botId + ':ranked') % 53)
}
