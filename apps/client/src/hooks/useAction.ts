import { useState } from 'react'
import { toast } from '../stores/feedback.store'
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    setBusy(true)
    setError('')
    try {
      return await action()
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Không xử lý được yêu cầu.'
      setError(message)
      toast(message, 'error')
      return undefined
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}
