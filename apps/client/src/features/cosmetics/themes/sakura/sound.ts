export function playSakuraSound(kind: 'capture' | 'lost') {
  const context = new AudioContext(), start = context.currentTime
  const notes = kind === 'capture' ? [784, 1174.66, 1568] : [659.25, 523.25, 392, 261.63]
  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator(), gain = context.createGain(), at = start + index * .11
    oscillator.type = index === 0 ? 'triangle' : 'sine'
    oscillator.frequency.setValueAtTime(frequency, at)
    gain.gain.setValueAtTime(.001, at)
    gain.gain.exponentialRampToValueAtTime(.023, at + .018)
    gain.gain.exponentialRampToValueAtTime(.001, at + .75)
    oscillator.connect(gain); gain.connect(context.destination)
    oscillator.start(at); oscillator.stop(at + .8)
    if (index === notes.length - 1) oscillator.onended = () => { void context.close() }
  })
  void context.resume().catch(() => context.close())
}
