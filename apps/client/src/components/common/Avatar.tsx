import { useState, type ReactNode } from 'react'
import { mediaUrl } from '../../utils/media'

export function Avatar({
  name,
  src,
  fallback,
  online,
  small = false
}: {
  name: string
  src?: string | null
  fallback?: ReactNode
  online?: boolean
  small?: boolean
}) {
  const [failedSrc, setFailedSrc] = useState<string>()
  return (
    <span className={`avatar ${small ? 'small' : ''}`} title={name}>
      {src && src !== failedSrc ? (
        <img src={mediaUrl(src)} alt={name} referrerPolicy="no-referrer" onError={() => setFailedSrc(src)} />
      ) : (
        <span>{fallback ?? name.trim().slice(0, 1).toLocaleUpperCase('vi')}</span>
      )}
      {online && <i aria-label="Đang online" />}
    </span>
  )
}
