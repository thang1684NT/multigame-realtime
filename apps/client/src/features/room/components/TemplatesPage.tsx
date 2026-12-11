import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeading } from '../../../components/common/PageHeading'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Field, Input, Select } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import { GAME_META } from '../../../constants/games'
import { useAction } from '../../../hooks/useAction'
import { toast } from '../../../stores/feedback.store'
import { useLobbyStore } from '../../lobby/stores/lobby.store'
import { roomsApi, type Room } from '../services/room-template.service'
export default function TemplatesPage() {
  const rooms = useQuery({
      queryKey: ['room-templates'],
      queryFn: ({ signal }) => roomsApi.list(signal)
    }),
    [editing, setEditing] = useState<Room | 'new' | null>(null),
    action = useAction(),
    dialog = useDialog(),
    navigate = useNavigate()
  const model = typeof editing === 'object' ? editing : null
  return (
    <>
      <PageHeading
        title="Mẫu phòng của bạn"
        description="Lưu cấu hình quen thuộc để bắt đầu nhanh hơn."
        action={
          <Button onClick={() => setEditing('new')}>
            <Plus size={17} />
            Tạo mẫu phòng
          </Button>
        }
      />
      <section className="surface templates-list">
        {rooms.isLoading ? (
          <Loading />
        ) : rooms.error ? (
          <ErrorState message={rooms.error.message} retry={() => void rooms.refetch()} />
        ) : !rooms.data?.length ? (
          <EmptyState
            title="Chưa có mẫu phòng"
            description="Tạo một mẫu cho những cuộc hẹn thường xuyên."
          />
        ) : (
          rooms.data.map((room) => (
            <article className="template-row" key={room.id}>
              <div>
                <h2>{room.name}</h2>
                <p>
                  {GAME_META[room.game].name} ·{' '}
                  {room.visibility === 'PUBLIC' ? 'Công khai' : 'Riêng tư'}
                </p>
              </div>
              <div className="editor-actions">
                <Button
                  variant="secondary"
                  onClick={() => {
                    useLobbyStore.getState().setDialog({ kind: 'create', game: room.game })
                    navigate('/')
                  }}
                >
                  Dùng mẫu
                  <ArrowRight size={16} />
                </Button>
                <button
                  className="icon-button"
                  aria-label={'Sửa mẫu ' + room.name}
                  onClick={() => setEditing(room)}
                >
                  <Pencil size={17} />
                </button>
                <button
                  className="icon-button"
                  aria-label={'Xóa mẫu ' + room.name}
                  onClick={() =>
                    void action.run(async () => {
                      if (await dialog.confirm('Xóa mẫu phòng “' + room.name + '”?')) {
                        await roomsApi.remove(room.id)
                        await rooms.refetch()
                        toast('Đã xóa mẫu.')
                      }
                    })
                  }
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </article>
          ))
        )}
      </section>
      <Modal
        open={Boolean(editing)}
        title={model ? 'Sửa mẫu phòng' : 'Tạo mẫu phòng'}
        onClose={() => setEditing(null)}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            const name = String(data.get('name')).trim()
            if (!name) {
              action.setError('Nhập tên phòng.')
              return
            }
            const input = {
              name,
              game: data.get('game') as Room['game'],
              visibility: data.get('visibility') as Room['visibility']
            }
            void action.run(async () => {
              if (model) await roomsApi.update(model.id, input)
              else await roomsApi.create(input)
              await rooms.refetch()
              setEditing(null)
              toast('Đã lưu mẫu phòng.')
            })
          }}
        >
          <Field id="template-name" label="Tên phòng">
            <Input
              id="template-name"
              name="name"
              defaultValue={model?.name ?? ''}
              maxLength={80}
              required
              autoFocus
            />
          </Field>
          <Field id="template-game" label="Trò chơi">
            <Select id="template-game" name="game" defaultValue={model?.game ?? 'CHESS'}>
              {Object.entries(GAME_META).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="template-visibility" label="Hiển thị">
            <Select
              id="template-visibility"
              name="visibility"
              defaultValue={model?.visibility ?? 'PUBLIC'}
            >
              <option value="PUBLIC">Công khai</option>
              <option value="PRIVATE">Riêng tư</option>
            </Select>
          </Field>
          {action.error && (
            <p role="alert" className="field-error">
              {action.error}
            </p>
          )}
          <Button busy={action.busy}>Lưu mẫu phòng</Button>
        </form>
      </Modal>
    </>
  )
}
