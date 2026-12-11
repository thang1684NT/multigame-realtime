export function playTurnSound() {
  try {
    const preferences = JSON.parse(localStorage.getItem('multigame-preferences') ?? '{}')
    if (preferences.sound === false || typeof AudioContext === 'undefined') return
    const context = new AudioContext(),
      oscillator = context.createOscillator(),
      gain = context.createGain()
    oscillator.frequency.value = 660
    gain.gain.value = 0.035
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + 0.12)
    oscillator.onended = () => {
      void context.close()
    }
    void context.resume().catch(() => context.close())
  } catch {
    /* Sound remains optional when browser audio/storage is unavailable. */
  }
}
