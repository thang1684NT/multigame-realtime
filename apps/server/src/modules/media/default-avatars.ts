import { randomInt } from 'node:crypto'

/**
 * The 40 built-in avatars, mirrored on Cloudinary under
 * `multigame/avatars/defaults/<id>` (uploaded once from the asset pack).
 * Accounts store the path itself in `avatarUrl`, so a randomly assigned
 * default stays fixed until the user picks another one or uploads their own.
 */
export const DEFAULT_AVATARS = [
  { id: 'avatar-01-fox', label: 'Cáo' },
  { id: 'avatar-02-panda', label: 'Gấu trúc' },
  { id: 'avatar-03-tiger', label: 'Hổ' },
  { id: 'avatar-04-owl', label: 'Cú' },
  { id: 'avatar-05-dragon', label: 'Rồng' },
  { id: 'avatar-06-cat', label: 'Mèo' },
  { id: 'avatar-07-dog', label: 'Chó' },
  { id: 'avatar-08-rabbit', label: 'Thỏ' },
  { id: 'avatar-09-bear', label: 'Gấu' },
  { id: 'avatar-10-wolf', label: 'Sói' },
  { id: 'avatar-11-lion', label: 'Sư tử' },
  { id: 'avatar-12-frog', label: 'Ếch' },
  { id: 'avatar-13-penguin', label: 'Chim cánh cụt' },
  { id: 'avatar-14-monkey', label: 'Khỉ' },
  { id: 'avatar-15-koala', label: 'Koala' },
  { id: 'avatar-16-pig', label: 'Heo' },
  { id: 'avatar-17-rooster', label: 'Gà' },
  { id: 'avatar-18-elephant', label: 'Voi' },
  { id: 'avatar-19-raccoon', label: 'Gấu mèo' },
  { id: 'avatar-20-turtle', label: 'Rùa' },
  { id: 'avatar-01-knight', label: 'Hiệp sĩ' },
  { id: 'avatar-02-wizard', label: 'Pháp sư' },
  { id: 'avatar-03-witch', label: 'Phù thủy' },
  { id: 'avatar-04-elf-archer', label: 'Cung thủ elf' },
  { id: 'avatar-05-ninja', label: 'Ninja' },
  { id: 'avatar-06-samurai', label: 'Samurai' },
  { id: 'avatar-07-pirate', label: 'Hải tặc' },
  { id: 'avatar-08-viking', label: 'Viking' },
  { id: 'avatar-09-robot', label: 'Robot' },
  { id: 'avatar-10-astronaut', label: 'Phi hành gia' },
  { id: 'avatar-11-cowboy', label: 'Cao bồi' },
  { id: 'avatar-12-detective', label: 'Thám tử' },
  { id: 'avatar-13-superhero', label: 'Siêu anh hùng' },
  { id: 'avatar-14-queen', label: 'Nữ hoàng' },
  { id: 'avatar-15-king', label: 'Vua' },
  { id: 'avatar-16-jester', label: 'Hề' },
  { id: 'avatar-17-chef', label: 'Đầu bếp' },
  { id: 'avatar-18-rocker', label: 'Nhạc sĩ rock' },
  { id: 'avatar-19-gamer', label: 'Game thủ' },
  { id: 'avatar-20-alien', label: 'Người ngoài hành tinh' }
] as const

export type DefaultAvatar = (typeof DEFAULT_AVATARS)[number]

export const defaultAvatarPath = (avatar: DefaultAvatar) => `multigame/avatars/defaults/${avatar.id}`

export function isDefaultAvatarPath(value: unknown): value is string {
  return typeof value === 'string' && DEFAULT_AVATARS.some(avatar => defaultAvatarPath(avatar) === value)
}

/** Stable pick for a seed (e.g. a ranked bot profile keeps the same face). */
export function defaultAvatarForSeed(seed: string): DefaultAvatar {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  return DEFAULT_AVATARS[hash % DEFAULT_AVATARS.length]
}

/** Random default, optionally avoiding paths already present in a room. */
export function randomDefaultAvatar(excludePaths: Iterable<string | undefined | null> = []): DefaultAvatar {
  const excluded = new Set(excludePaths)
  const pool = DEFAULT_AVATARS.filter(avatar => !excluded.has(defaultAvatarPath(avatar)))
  return pool[randomInt(pool.length)] ?? DEFAULT_AVATARS[0]
}

export const randomDefaultAvatarPath = (excludePaths?: Iterable<string | undefined | null>) =>
  defaultAvatarPath(randomDefaultAvatar(excludePaths))
