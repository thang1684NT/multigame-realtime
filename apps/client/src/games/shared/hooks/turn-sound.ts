import { useCosmeticSound } from '../../../features/cosmetics/store'
import type { SkinTheme } from '@multigame/contracts/cosmetics'
import { playSakuraSound } from '../../../features/cosmetics/themes/sakura/sound'

export function playTurnSound() {
  playGameSound('turn')
}

export function playGameSound(kind: 'turn' | 'warning' | 'capture' | 'lost' | 'move' | 'correct', preset: NonNullable<SkinTheme['sound']> = useCosmeticSound.getState().preset) {
  try {
    const preferences = JSON.parse(localStorage.getItem('multigame-preferences') ?? '{}')
    if (preferences.sound === false || typeof AudioContext === 'undefined') return
    if (preset === 'bamboo' && (kind === 'capture' || kind === 'lost')) { playSakuraSound(kind); return }
    const context = new AudioContext(),
      oscillator = context.createOscillator(),
      gain = context.createGain()
    const duration = kind === 'lost' ? 0.55 : kind === 'capture' ? 0.25 : preset === 'bamboo' ? 0.18 : 0.12
    const multiplier = preset === 'bamboo' ? 0.55 : preset === 'crystal' ? 1.45 : preset === 'soft' ? 0.75 : 1
    oscillator.type = preset === 'bamboo' ? 'triangle' : 'sine'
    oscillator.frequency.value = (kind === 'warning' ? 880 : kind === 'lost' ? 330 : kind === 'capture' ? 520 : kind === 'move' ? 420 : kind === 'correct' ? 990 : 660) * multiplier
    if (kind === 'lost' || kind === 'capture')
      oscillator.frequency.exponentialRampToValueAtTime(kind === 'lost' ? 110 : 180, context.currentTime + duration)
    gain.gain.value = preset === 'soft' ? 0.018 : 0.035
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + duration)
    oscillator.onended = () => {
      void context.close()
    }
    void context.resume().catch(() => context.close())
  } catch {
    /* Sound remains optional when browser audio/storage is unavailable. */
  }
}
