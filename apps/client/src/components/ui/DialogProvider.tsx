import { createContext, useContext, useRef, useState, type PropsWithChildren } from 'react'
import { Button } from './Button'
import { Modal } from './Modal'
type Request = {
  text: string
  kind: 'confirm' | 'prompt'
  min: number
  resolve: (value: string | boolean | null) => void
}
type DialogActions = {
  confirm: (text: string) => Promise<boolean>
  prompt: (text: string, min?: number) => Promise<string | null>
}
const Context = createContext<DialogActions | null>(null)
export function DialogProvider({ children }: PropsWithChildren) {
  const [active, setActive] = useState<Request | null>(null),
    [value, setValue] = useState(''),
    [error, setError] = useState('')
  const queue = useRef<Request[]>([]),
    busy = useRef(false)
  const next = () => {
    const request = queue.current.shift() ?? null
    busy.current = Boolean(request)
    setValue('')
    setError('')
    setActive(request)
  }
  const ask = (text: string, kind: Request['kind'], min = 3) =>
    new Promise<string | boolean | null>((resolve) => {
      queue.current.push({ text, kind, min, resolve })
      if (!busy.current) next()
    })
  const finish = (answer: string | boolean | null) => {
    active?.resolve(answer)
    next()
  }
  return (
    <Context.Provider
      value={{
        confirm: (text) => ask(text, 'confirm').then(Boolean),
        prompt: (text, min = 3) =>
          ask(text, 'prompt', min).then((value) => (typeof value === 'string' ? value : null))
      }}
    >
      {children}
      <Modal
        open={Boolean(active)}
        title={active?.kind === 'prompt' ? 'Thêm thông tin' : 'Xác nhận thao tác'}
        onClose={() => finish(active?.kind === 'prompt' ? null : false)}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (active?.kind === 'prompt' && value.trim().length < active.min) {
              setError(`Nhập ít nhất ${active.min} ký tự.`)
              return
            }
            finish(active?.kind === 'prompt' ? value.trim() : true)
          }}
        >
          <label htmlFor="dialog-value">{active?.text}</label>
          {active?.kind === 'prompt' && (
            <textarea
              id="dialog-value"
              autoFocus
              value={value}
              rows={3}
              maxLength={1000}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => finish(active?.kind === 'prompt' ? null : false)}
            >
              Hủy
            </Button>
            <Button type="submit">Xác nhận</Button>
          </div>
        </form>
      </Modal>
    </Context.Provider>
  )
}
export const useDialog = () => {
  const context = useContext(Context)
  if (!context) throw new Error('DialogProvider is required')
  return context
}
export const useDialogOptional = () => useContext(Context)
