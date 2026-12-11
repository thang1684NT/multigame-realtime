export function playTurnSound() {
  playGameSound('turn')
}

export function playGameSound(kind: 'turn' | 'warning' | 'capture' | 'lost') {
  try {
    const preferences = JSON.parse(localStorage.getItem('multigame-preferences') ?? '{}')
    if (preferences.sound === false || typeof AudioContext === 'undefined') return
    const context = new AudioContext(),
      oscillator = context.createOscillator(),
      gain = context.createGain()
    const duration = kind === 'lost' ? 0.55 : kind === 'capture' ? 0.22 : 0.12
    oscillator.frequency.value = kind === 'warning' ? 880 : kind === 'lost' ? 330 : kind === 'capture' ? 520 : 660
    if (kind === 'lost' || kind === 'capture')
      oscillator.frequency.exponentialRampToValueAtTime(kind === 'lost' ? 110 : 180, context.currentTime + duration)
    gain.gain.value = 0.035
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
