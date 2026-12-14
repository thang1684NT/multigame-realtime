import { useEffect, useRef, useState } from 'react'
import type { MeoView } from '@multigame/contracts/meono'

const notes: Record<string, number[]> = {
  deal: [290, 350, 430], played: [410, 310], drew: [300, 445], noped: [180, 130],
  defused: [480, 640, 800], exploded: [160, 94, 55], shuffled: [256, 390, 240, 460], over: [392, 494, 587, 784]
}

export function useMeoSound(game: MeoView) {
  const audio = useRef<AudioContext | null>(null)
  const [muted, setMuted] = useState(() => localStorage.getItem('meono-muted') === '1')
  const enable = () => {
    if (!window.AudioContext) return
    audio.current ??= new AudioContext()
    if (audio.current.state === 'suspended') void audio.current.resume().catch(() => {})
  }
  useEffect(() => {
    window.addEventListener('pointerdown', enable, { once: true })
    return () => {
      window.removeEventListener('pointerdown', enable)
      void audio.current?.close()
      audio.current = null
    }
  }, [])
  useEffect(() => {
    if (muted || document.hidden) return
    enable()
    const ctx = audio.current
    if (!ctx || ctx.state !== 'running') return
    const sequence = notes[game.phase === 'over' ? 'over' : game.last] ?? [380]
    sequence.forEach((pitch, i) => {
      const start = ctx.currentTime + i * .085
      const osc = ctx.createOscillator(), gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = pitch
      gain.gain.setValueAtTime(.065, start)
      gain.gain.exponentialRampToValueAtTime(.001, start + .16)
      osc.connect(gain).connect(ctx.destination)
      osc.start(start)
      osc.stop(start + .17)
    })
  }, [game.last, game.phase, game.revision, muted])
  return { muted, enable, toggle: () => { enable(); localStorage.setItem('meono-muted', muted ? '0' : '1'); setMuted(!muted) } }
}
