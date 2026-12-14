import { Check, ImagePlus, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Avatar } from '../../../components/common/Avatar'
import { Button } from '../../../components/ui/Button'
import { mediaUrl } from '../../../utils/media'

export type DefaultAvatar = { id: string; label: string; path: string }

function AvatarChoice(props: {
  avatar: DefaultAvatar
  active: boolean
  disabled?: boolean
  onPick: () => void
}) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return <button
    type="button"
    role="radio"
    aria-checked={props.active}
    aria-label={'Dùng avatar ' + props.avatar.label}
    title={props.avatar.label}
    className={props.active ? 'active' : ''}
    disabled={props.disabled}
    onClick={props.onPick}
  >
    <img
      src={mediaUrl(props.avatar.path)}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
    {props.active && <span className="avatar-default-check" aria-hidden="true"><Check size={12} /></span>}
  </button>
}

export function AvatarEditor(props: {
  name: string
  avatarUrl?: string | null
  defaultAvatars?: DefaultAvatar[]
  loading?: boolean
  busy?: boolean
  onUpload: (file: File) => void
  onPickDefault: (index: number) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const selected = props.defaultAvatars?.find(avatar => avatar.path === props.avatarUrl)
  const choose = (file?: File | null) => {
    if (!file || props.busy) return
    props.onUpload(file)
  }
  return <section
    className={`avatar-editor ${dragging ? 'is-dragging' : ''}`}
    aria-labelledby="avatar-editor-heading"
    onDragOver={event => {
      if (props.busy) return
      event.preventDefault()
      setDragging(true)
    }}
    onDragLeave={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
    }}
    onDrop={event => {
      event.preventDefault()
      setDragging(false)
      choose(event.dataTransfer.files?.[0])
    }}
  >
    <div className="avatar-editor-main">
      <div className="avatar-editor-preview">
        <Avatar name={props.name} src={props.avatarUrl} />
        {props.busy && <span className="avatar-editor-busy" role="status"><span className="spinner" aria-hidden="true" />Đang cập nhật…</span>}
      </div>
      <div className="avatar-editor-copy">
        <span className="avatar-editor-kicker"><ImagePlus size={14} />Ảnh hồ sơ</span>
        <h3 id="avatar-editor-heading">Ảnh đại diện</h3>
        <p>Ảnh này xuất hiện ở hồ sơ, phòng chơi và bảng xếp hạng của bạn.</p>
        <div className="avatar-editor-actions">
          <Button type="button" variant="secondary" busy={props.busy} onClick={() => input.current?.click()}>
            <Upload size={16} />Tải ảnh lên
          </Button>
          <span className="avatar-editor-hint">PNG, JPG hoặc WebP · tối đa 2 MB</span>
        </div>
      </div>
    </div>
    <input
      ref={input}
      id="profile-avatar"
      type="file"
      className="sr-only"
      accept="image/png,image/jpeg,image/webp"
      aria-label="Tải ảnh đại diện lên"
      disabled={props.busy}
      onChange={event => {
        choose(event.target.files?.[0])
        event.target.value = ''
      }}
    />
    <div className="avatar-defaults">
      <header className="avatar-defaults-heading">
        <div><h4>Hoặc chọn avatar mặc định</h4><small>{selected ? `Đang dùng: ${selected.label}` : props.avatarUrl ? 'Đang dùng ảnh bạn tải lên' : 'Chưa chọn ảnh đại diện'}</small></div>
        <span className="tag">Bộ ảnh có sẵn</span>
      </header>
      {props.loading ? <div className="avatar-defaults-grid" aria-label="Đang tải avatar mặc định">
        {Array.from({ length: 10 }, (_, index) => <span key={index} className="avatar-default-skeleton" />)}
      </div> : props.defaultAvatars?.length ? <div className="avatar-defaults-grid" role="radiogroup" aria-label="Avatar mặc định">
        {props.defaultAvatars.map((avatar, index) => <AvatarChoice
          key={avatar.id}
          avatar={avatar}
          active={props.avatarUrl === avatar.path}
          disabled={props.busy}
          onPick={() => props.onPickDefault(index)}
        />)}
      </div> : <p className="hint">Chưa tải được danh sách avatar mặc định.</p>}
    </div>
    {dragging && <div className="avatar-drop-overlay"><Upload size={22} /><strong>Thả ảnh để cập nhật</strong></div>}
  </section>
}
