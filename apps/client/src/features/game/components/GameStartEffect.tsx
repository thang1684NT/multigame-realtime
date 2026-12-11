import { useEffect, useState } from 'react'
export function GameStartEffect({ matchId }: { matchId?: string }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!matchId) return
    setVisible(true)
    const timer = window.setTimeout(() => setVisible(false), 1300)
    return () => clearTimeout(timer)
  }, [matchId])
  return visible ? (
    <div className="game-start-effect" aria-live="polite" key={matchId}>
      <span>VÁN MỚI</span>
      <strong>CHIẾN THÔI!</strong>
      <i />
    </div>
  ) : null
}
