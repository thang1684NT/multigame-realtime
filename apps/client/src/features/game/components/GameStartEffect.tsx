import { useEffect, useState } from 'react'
import { useCountdown } from '../hooks/useCountdown'
export function GameStartEffect({ matchId, startsAt }: { matchId?: string; startsAt?: number }) {
  const [visible, setVisible] = useState(false)
  const count = useCountdown(startsAt)
  useEffect(() => {
    if (!matchId || (startsAt && Date.now() >= startsAt)) return
    setVisible(true)
    const timer = window.setTimeout(() => setVisible(false), Math.max(0, (startsAt ?? Date.now()) - Date.now()) + 700)
    return () => clearTimeout(timer)
  }, [matchId, startsAt])
  return visible ? (
    <div className={`game-start-effect ${count ? 'is-counting' : 'is-starting'}`} role="status" aria-live="assertive" key={matchId}>
      <span>{count ? 'SẴN SÀNG CHƯA?' : 'VÁN ĐẤU BẮT ĐẦU'}</span>
      <strong key={count}>{count || 'CHIẾN THÔI!'}</strong>
      <small>{count ? 'Tập trung. Đến lượt bạn tỏa sáng.' : 'Chúc bạn một ván đấu thật hay.'}</small>
      <i />
    </div>
  ) : null
}
