import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import type { Socket } from 'socket.io-client'
import { lobbyClient } from '../../../lib/socket'

/** Sends guesses. Mount it with a new key each round so nothing carries over from the last word. */
export function GuessForm({
  socket,
  roomCode,
  alreadyGuessed,
  waiting = false
}: {
  socket: Socket | null
  roomCode: string
  alreadyGuessed: boolean
  /** The next round has not opened yet. */
  waiting?: boolean
}) {
  const [text, setText] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [close, setClose] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // Only with a mouse or trackpad: on a phone, focusing would throw the keyboard over the board.
    if (waiting || alreadyGuessed || !window.matchMedia?.('(pointer: fine)').matches) return
    if (!document.querySelector('dialog[open]')) input.current?.focus()
  }, [waiting, alreadyGuessed])

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    setClose(false)
    const trimmed = text.trim()
    if (!trimmed) {
      setError('Nhập câu đoán của bạn.')
      return
    }
    if (!socket || busy) return
    setBusy(true)
    try {
      const result = await lobbyClient.submitGuess(socket, { code: roomCode, text: trimmed })
      setText('')
      if (result.correct) setNotice(`Chính xác! Bạn nhận +${result.pointsEarned} điểm.`)
      else if (result.close) {
        setClose(true)
        setNotice(`“${trimmed}” gần đúng rồi!`)
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể gửi câu đoán.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="chat-form guess-form" onSubmit={submit} noValidate>
      <label htmlFor="pictionary-guess-input" className="sr-only">
        Đoán từ khóa
      </label>
      {notice && (
        <p className={close ? 'pic-guess-notice close' : 'pic-guess-notice'} role="status">
          {notice}
        </p>
      )}
      <div className="inline-form">
        {/* Not disabled while sending: that would drop focus and close the phone keyboard. */}
        <input
          id="pictionary-guess-input"
          ref={input}
          value={text}
          disabled={alreadyGuessed || waiting}
          autoComplete="off"
          maxLength={120}
          placeholder={waiting ? 'Chờ vòng mới bắt đầu…' : alreadyGuessed ? 'Bạn đã đoán đúng vòng này!' : 'Gõ từ bạn đoán'}
          onChange={(event) => {
            setText(event.target.value)
            setError('')
          }}
        />
        <button type="submit" className="primary" disabled={busy || alreadyGuessed || waiting || !socket}>
          Đoán
        </button>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
