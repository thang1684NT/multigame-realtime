import { useEffect, useState, type ReactNode } from 'react'
import type { PictionaryPublicState } from '@multigame/contracts'
import { playGameSound } from '../../shared/hooks/turn-sound'

const LOW_TIME_SECONDS = 15

/** The server hint separates letters with one space and words with three. */
function wordsFromHint(hint: string) {
  return hint.split('   ').map((word) => word.split(' '))
}

function useSecondsLeft(state: PictionaryPublicState) {
  const [seconds, setSeconds] = useState(state.roundDurationSec)
  useEffect(() => {
    // During the break the deadline is further away than a whole round.
    const update = () =>
      setSeconds(Math.min(state.roundDurationSec, Math.max(0, Math.ceil((Date.parse(state.roundEndsAt) - Date.now()) / 1000))))
    update()
    if (state.status !== 'DRAWING') return
    const timer = window.setInterval(update, 500)
    return () => window.clearInterval(timer)
  }, [state.roundEndsAt, state.roundDurationSec, state.status])
  return state.status === 'DRAWING' ? seconds : 0
}

/** Round heading, the word (or its blanks) on one card, and the clock. */
export function WordStrip({
  state,
  isDrawer,
  action,
  onBreak = false
}: {
  state: PictionaryPublicState
  isDrawer: boolean
  action?: ReactNode
  /** The break screen already shows the last answer. */
  onBreak?: boolean
}) {
  const seconds = useSecondsLeft(state)
  const drawing = state.status === 'DRAWING'
  const hurry = drawing && !onBreak && (seconds === 10 || (seconds > 0 && seconds <= 3))
  useEffect(() => {
    if (hurry) playGameSound('warning')
  }, [hurry, seconds])
  const words = state.secretWord
    ? state.secretWord.normalize('NFC').split(' ').map((word) => [...word])
    : wordsFromHint(state.hint ?? Array(state.wordLength).fill('_').join(' '))
  const letters = words.reduce((total, word) => total + word.length, 0)
  const shape = `${words.length} tiếng, ${letters} chữ cái`
  const hidden = words.some((word) => word.includes('_'))
  return (
    <header className="pic-strip">
      <div className="pic-role">
        <h2 id="pictionary-heading">
          Vẽ đoán chữ · Vòng {state.roundIndex + 1}/{state.totalRounds}
        </h2>
        <p>
          {isDrawer && drawing ? 'Bạn vẽ từ này, đừng viết chữ' : <>Người vẽ: <strong>{state.drawerNickname}</strong></>}
          {drawing && !isDrawer && <span> · {shape}</span>}
        </p>
        {state.revealedWord && drawing && !onBreak && (
          <p className="pic-previous" role="status">
            Vòng trước: <strong>{state.revealedWord}</strong>
          </p>
        )}
      </div>

      <div className={hidden ? 'pic-word is-hint' : 'pic-word'}>
        {words.map((word, wordIndex) => (
          <span className="pic-syllable" key={wordIndex} aria-hidden="true">
            {/* A fully known word is one run of text, so the font can space its letters properly. */}
            {hidden
              ? word.map((letter, index) =>
                  letter === '_' ? <span className="pic-blank" key={index} /> : <span className="pic-letter" key={index}>{letter}</span>
                )
              : word.join('')}
          </span>
        ))}
        {drawing && isDrawer && state.secretWord ? (
          <span className="sr-only" data-testid="secret-word-badge">
            Từ khóa của bạn: {state.secretWord}
          </span>
        ) : (
          <span className="sr-only">
            {state.secretWord ? `Đáp án: ${state.secretWord}` : `Từ khóa ${shape}. Gợi ý: ${state.hint ?? ''}`}
          </span>
        )}
      </div>

      <div className="pic-side-status">
        {drawing ? (
          <span className={seconds <= LOW_TIME_SECONDS ? 'pic-clock low' : 'pic-clock'} role="timer" aria-label="Thời gian còn lại">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </span>
        ) : (
          state.status === 'FINISHED' && <span className="status-pill winner">Đã kết thúc ván!</span>
        )}
        {action}
      </div>

      <div className={seconds <= LOW_TIME_SECONDS ? 'pic-timebar low' : 'pic-timebar'} aria-hidden="true">
        <i style={{ width: `${Math.min(100, (seconds / state.roundDurationSec) * 100)}%` }} />
      </div>
    </header>
  )
}
