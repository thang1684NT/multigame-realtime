export const UNO_RANKS = [
  { key: 'rookie', name: 'Rookie', label: 'Tân Thủ', min: 0, max: 499 },
  { key: 'apprentice', name: 'Apprentice', label: 'Tập Sự', min: 500, max: 799 },
  { key: 'skilled', name: 'Skilled', label: 'Thiện Xạ', min: 800, max: 1099 },
  { key: 'advanced', name: 'Advanced', label: 'Cao Thủ', min: 1100, max: 1399 },
  { key: 'elite', name: 'Elite', label: 'Tinh Anh', min: 1400, max: 1699 },
  { key: 'master', name: 'Master', label: 'Bậc Thầy', min: 1700, max: 1999 },
  { key: 'grandmaster', name: 'Grandmaster', label: 'Đại Cao Thủ', min: 2000, max: 2299 },
  { key: 'legendary', name: 'Legendary', label: 'Vô Song', min: 2300, max: null }
]

export function unoRank(rating) {
  return UNO_RANKS.find(rank => rating >= rank.min && (rank.max === null || rating <= rank.max)) ?? UNO_RANKS[0]
}

/** UNO (MỘT!) constants shared by client and server. */
export const UNO_START_RATING = 400
export const UNO_RANKED_PLAYERS = 4
export const UNO_MIN_PLAYERS = 2
export const UNO_MAX_PLAYERS = 6
export const UNO_TURN_SECONDS = 30
export const UNO_CALL_WINDOW_MS = 5000
export const UNO_CARDS_PER_PLAYER = 7
