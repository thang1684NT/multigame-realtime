import { playGameSound } from '../../games/shared/hooks/turn-sound'
import { mediaUrl } from '../../utils/media'
import type { XiangqiSkin } from './resolve'

const cache = new Map<string, HTMLAudioElement>()

function soundEnabled() {
  try {
    const preferences = JSON.parse(localStorage.getItem('multigame-preferences') ?? '{}')
    return preferences.sound !== false
  } catch {
    return true
  }
}

function clip(skin: XiangqiSkin, kind: 'move' | 'capture' | 'check' | 'turn' | 'lost' | 'warning') {
  if (kind === 'move') return skin.sounds.move
  if (kind === 'capture') return skin.sounds.capture
  if (kind === 'check' || kind === 'lost') return skin.sounds.check
  return undefined
}

/**
 * Plays the equipped xiangqi clip and falls back to the synthesized bamboo
 * preset when the skin ships no audio. Files are cached per URL so repeated
 * moves do not allocate new media elements.
 */
export function playXiangqiSound(kind: 'move' | 'capture' | 'check' | 'turn' | 'lost' | 'warning', skin: XiangqiSkin) {
  if (!soundEnabled()) return
  const source = clip(skin, kind)
  if (!source) { playGameSound(kind === 'check' ? 'turn' : kind, 'bamboo'); return }
  const url = mediaUrl(source)
  let audio = cache.get(url)
  if (!audio) {
    audio = new Audio(url)
    audio.preload = 'auto'
    audio.volume = 0.72
    cache.set(url, audio)
  }
  try {
    audio.currentTime = 0
    void audio.play().catch(() => undefined)
  } catch {
    // Autoplay policies can reject the first play; the next gesture succeeds.
  }
}
