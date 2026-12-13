import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AVATARS,
  defaultAvatarForSeed,
  defaultAvatarPath,
  isDefaultAvatarPath,
  randomDefaultAvatarPath
} from '../modules/media/default-avatars.js'
import { mediaPath } from '../modules/media/media.service.js'

describe('default avatars', () => {
  it('ships 40 unique Cloudinary-backed defaults with valid media paths', () => {
    expect(DEFAULT_AVATARS).toHaveLength(40)
    expect(new Set(DEFAULT_AVATARS.map(avatar => avatar.id)).size).toBe(40)
    for (const avatar of DEFAULT_AVATARS) {
      expect(mediaPath.safeParse(defaultAvatarPath(avatar)).success).toBe(true)
      expect(isDefaultAvatarPath(defaultAvatarPath(avatar))).toBe(true)
    }
    expect(isDefaultAvatarPath('multigame/avatars/someone/else')).toBe(false)
    expect(isDefaultAvatarPath('https://example.com/avatar.png')).toBe(false)
  })

  it('picks stably by seed so a ranked bot profile keeps the same face', () => {
    expect(defaultAvatarForSeed('bot-profile-1')).toEqual(defaultAvatarForSeed('bot-profile-1'))
    expect(DEFAULT_AVATARS).toContainEqual(defaultAvatarForSeed('bot-profile-1'))
  })

  it('assigns a random default that avoids paths already used in the room', () => {
    const taken = DEFAULT_AVATARS.slice(0, 39).map(defaultAvatarPath)
    expect(randomDefaultAvatarPath(taken)).toBe(defaultAvatarPath(DEFAULT_AVATARS[39]))
    expect(isDefaultAvatarPath(randomDefaultAvatarPath())).toBe(true)
  })
})
