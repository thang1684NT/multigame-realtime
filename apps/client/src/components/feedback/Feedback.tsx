import { AlertCircle, Inbox, LoaderCircle, X } from 'lucide-react'
import { useFeedbackStore } from '../../stores/feedback.store'
export function Loading({ label = 'Đang tải…' }: { label?: string }) {
  return (
    <div className="feedback" role="status">
      <LoaderCircle className="spin" size={24} />
      <span>{label}</span>
    </div>
  )
}
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="feedback error-state" role="alert">
      <AlertCircle />
      <p>{message}</p>
      {retry && (
        <button className="secondary" onClick={retry}>
          Thử lại
        </button>
      )}
    </div>
  )
}
export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="feedback empty-state">
      <Inbox />
      <h3>{title}</h3>
      {description && <p>{description}</p>}
    </div>
  )
}
export function Toasts() {
  const { toasts, dismiss } = useFeedbackStore()
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((item) => (
        <div
          key={item.id}
          className={`toast ${item.tone}`}
          role={item.tone === 'error' ? 'alert' : 'status'}
        >
          {item.message}
          <button aria-label="Đóng thông báo" onClick={() => dismiss(item.id)}>
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}
