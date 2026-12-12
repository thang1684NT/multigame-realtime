import { mediaUrl } from '../../utils/media'

export function Avatar({
  name,
  src,
  online,
  small = false
}: {
  name: string
  src?: string | null
  online?: boolean
  small?: boolean
}) {
  return (
    <span className={`avatar ${small ? 'small' : ''}`} title={name}>
      {src ? (
        <img src={mediaUrl(src)} alt={name} referrerPolicy="no-referrer" />
      ) : (
        <span>{name.trim().slice(0, 1).toLocaleUpperCase('vi')}</span>
      )}
      {online && <i aria-label="Đang online" />}
    </span>
  )
}
