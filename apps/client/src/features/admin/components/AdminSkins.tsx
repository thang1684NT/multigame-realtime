import { useState } from 'react'
import { Plus, Pencil, Upload, Eye, EyeOff, ImagePlus, Search } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import type {
  SkinCatalog,
  SkinItem,
  SkinLoadout,
  SkinTheme,
  SkinCategory,
  SkinRarity
} from '@multigame/contracts/cosmetics'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAction } from '../../../hooks/useAction'
import { useAppStore } from '../../../stores/app.store'
import { platformApi } from '../../../services/api'
import { queryClient } from '../../../lib/query-client'
import { toast } from '../../../stores/feedback.store'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { CATEGORIES, CATEGORY_LABELS, RARITY_LABELS, formatCoins } from '../../cosmetics/constants'
import { SkinPreview } from '../../cosmetics/components/SkinPreview'
import { mediaUrl, readImageFile } from '../../../utils/media'
import { AdminHeading, Pagination } from './AdminShared'
import {
  CAPTURE_EFFECTS,
  FINISHER_EFFECTS,
  ANNOUNCEMENT_STYLES
} from '@multigame/contracts/skin-effects'
import '../../../styles/admin-skins.css'

const initial = {
  name: '',
  slug: '',
  description: '',
  category: 'BOARD' as SkinCategory,
  game: '',
  sellIndividually: true,
  acceptsXu: false,
  xuPrice: 0,
  rarity: 'COMMON' as SkinRarity,
  price: 100,
  active: false,
  featured: false,
  previewImage: null as string | null,
  collection: '',
  theme: {} as SkinTheme,
  sortOrder: 0
}
type Draft = typeof initial
const skinDraft = (skin: SkinItem): Draft =>
  Object.fromEntries(Object.keys(initial).map((key) => [key, skin[key as keyof SkinItem]])) as Draft
export default function AdminSkins() {
  const [params, setParams] = useSearchParams(),
    action = useAction(),
    [editing, setEditing] = useState<{ id?: string; draft: Draft } | null>(null)
  const admin = useAppStore((s) => s.account?.role === 'ADMIN')
  const page = Number(params.get('page') || 1),
    query = useApiQuery<SkinCatalog>(
      'admin-skins',
      '/admin/skins?' + new URLSearchParams({ ...Object.fromEntries(params), pageSize: '12' }),
      admin
    )
  const all = useApiQuery<SkinCatalog>('admin-skin-preview', '/admin/skins?pageSize=100', admin)
  const update = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value)
      else p.delete(key)
      p.delete('page')
      return p
    })
  const refresh = async () => {
    await queryClient.invalidateQueries({
      predicate: (q) =>
        String(q.queryKey[0]).includes('skin') || String(q.queryKey[0]).includes('cosmetics')
    })
  }
  const patch = (values: Partial<Draft>) =>
    setEditing((e) => (e ? { ...e, draft: { ...e.draft, ...values } } : null))
  const patchTheme = (values: Partial<SkinTheme>) =>
    editing && patch({ theme: { ...editing.draft.theme, ...values } })
  if (!admin) return <EmptyState title="Chỉ quản trị viên được quản lý cửa hàng" />
  const draft = editing?.draft
  const preview = Object.fromEntries(
    (all.data?.items ?? [])
      .filter((i) => i.collection === (draft?.collection || 'Sakura Dạ Nguyệt'))
      .map((i) => [i.category, i])
  ) as SkinLoadout
  if (draft)
    preview[draft.category] = { ...draft, game: draft.game ?? '', sellIndividually: draft.sellIndividually ?? true, id: editing?.id || '', createdAt: '', updatedAt: '' }
  const upload = (
    file: File,
    field: 'previewImage' | 'backgroundImage' | 'boardTexture' | 'frameImage'
  ) =>
    action.run(async () => {
      const asset = await platformApi<{ path: string }>('/admin/skin-assets', {
        data: await readImageFile(file)
      })
      if (field === 'previewImage') patch({ previewImage: asset.path })
      else patchTheme({ [field]: asset.path })
      toast('Đã tải ảnh lên.')
    })
  return (
    <>
      <AdminHeading
        title="Skin & cửa hàng"
        description="Bộ sưu tập, giá Vàng và diện mạo trong trận đấu."
        action={
          <Button onClick={() => setEditing({ draft: { ...initial, theme: {} } })}>
            <Plus size={17} />
            Tạo skin
          </Button>
        }
      />
      <div className="admin-toolbar">
        <label className="admin-search">
          <Search size={16} />
          <input
            aria-label="Tìm skin"
            placeholder="Tìm tên, mã hoặc bộ sưu tập…"
            value={params.get('q') || ''}
            onChange={(e) => update('q', e.target.value)}
          />
        </label>
        <select
          aria-label="Loại skin"
          value={params.get('category') || ''}
          onChange={(e) => update('category', e.target.value)}
        >
          <option value="">Tất cả loại</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
        <select
          aria-label="Trạng thái bán"
          value={params.get('status') || 'all'}
          onChange={(e) => update('status', e.target.value)}
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="active">Đang bán</option>
          <option value="hidden">Đã ẩn</option>
        </select>
      </div>
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : !query.data?.items.length ? (
        <EmptyState title="Chưa có skin phù hợp" />
      ) : (
        <section className="surface admin-table-panel">
          <div className="admin-table-scroll">
            <table className="admin-table admin-skins-table">
              <thead>
                <tr>
                  <th>Vật phẩm</th>
                  <th>Loại</th>
                  <th>Bộ sưu tập</th>
                  <th>Giá Vàng</th>
                  <th>Độ hiếm</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((skin) => (
                  <tr key={skin.id}>
                    <td>
                      <div className="admin-user-cell">
                        {skin.previewImage ||
                        skin.theme.frameImage ||
                        skin.theme.backgroundImage ? (
                          <img
                            className="admin-skin-thumbnail"
                            src={mediaUrl(
                              skin.previewImage ||
                                skin.theme.frameImage ||
                                skin.theme.backgroundImage
                            )}
                            alt=""
                          />
                        ) : (
                          <ImagePlus size={24} />
                        )}
                        <span>
                          <strong>{skin.name}</strong>
                          <small>{skin.slug}</small>
                        </span>
                      </div>
                    </td>
                    <td>{CATEGORY_LABELS[skin.category]}</td>
                    <td className="muted">{skin.collection || '—'}</td>
                    <td>
                      <strong>{formatCoins(skin.price)}</strong>
                    </td>
                    <td>{RARITY_LABELS[skin.rarity]}</td>
                    <td>
                      <span className={`admin-status ${skin.active ? 'success' : ''}`}>
                        {skin.active ? 'Đang bán' : 'Đã ẩn'}
                      </span>
                    </td>
                    <td>
                      <div className="admin-inline-actions">
                        <Button
                          variant="ghost"
                          onClick={() => setEditing({ id: skin.id, draft: skinDraft(skin) })}
                        >
                          <Pencil size={15} />
                          Sửa
                        </Button>
                        <Button
                          variant="ghost"
                          aria-label={skin.active ? 'Ẩn ' + skin.name : 'Mở bán ' + skin.name}
                          busy={action.busy}
                          onClick={() =>
                            void action.run(async () => {
                              await platformApi(
                                '/admin/skins/' + skin.id,
                                { active: !skin.active },
                                'PATCH'
                              )
                              await refresh()
                            })
                          }
                        >
                          {skin.active ? <EyeOff size={16} /> : <Eye size={16} />}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <Pagination
        page={page}
        pageSize={12}
        total={query.data?.total ?? 0}
        onChange={(n) =>
          setParams((p) => {
            p.set('page', String(n))
            return p
          })
        }
      />
      <Modal
        wide
        open={Boolean(editing)}
        title={editing?.id ? 'Chỉnh sửa skin' : 'Tạo skin mới'}
        description="Ảnh tải lên chỉ lưu đường dẫn file. Xem thử trước khi mở bán."
        onClose={() => !action.busy && setEditing(null)}
      >
        {draft && (
          <form
            className="admin-skin-editor"
            onSubmit={(e) => {
              e.preventDefault()
              void action.run(async () => {
                await platformApi(
                  '/admin/skins' + (editing?.id ? '/' + editing.id : ''),
                  draft,
                  editing?.id ? 'PATCH' : 'POST'
                )
                await refresh()
                setEditing(null)
                toast('Đã lưu skin.')
              })
            }}
          >
            <div className="admin-editor-fields">
              <label>
                Tên skin
                <input
                  value={draft.name}
                  minLength={3}
                  maxLength={80}
                  required
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <label>
                Mã skin
                <input
                  value={draft.slug}
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  required
                  maxLength={80}
                  placeholder="sakura-board"
                  onChange={(e) => patch({ slug: e.target.value })}
                />
              </label>
              <div className="admin-form-row">
                <label>
                  Loại
                  <select
                    value={draft.category}
                    onChange={(e) => patch({ category: e.target.value as SkinCategory, theme: {} })}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Độ hiếm
                  <select
                    value={draft.rarity}
                    onChange={(e) => patch({ rarity: e.target.value as SkinRarity })}
                  >
                    {Object.entries(RARITY_LABELS).map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="admin-form-row">
                <label>
                  Giá Vàng
                  <input
                    type="number"
                    min="0"
                    max="1000000"
                    value={draft.price}
                    required
                    onChange={(e) => patch({ price: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Thứ tự
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    value={draft.sortOrder}
                    onChange={(e) => patch({ sortOrder: Number(e.target.value) })}
                  />
                </label>
              </div>
              <div className="admin-form-row">
                <label>
                  <input
                    type="checkbox"
                    checked={draft.acceptsXu}
                    onChange={(e) => patch({ acceptsXu: e.target.checked, xuPrice: e.target.checked ? Math.max(draft.xuPrice, 1000) : draft.xuPrice })}
                  />{' '}
                  Cho mua bằng Xu
                </label>
                <label>
                  Giá Xu
                  <input
                    type="number"
                    min="0"
                    max="10000000"
                    disabled={!draft.acceptsXu}
                    value={draft.xuPrice}
                    onChange={(e) => patch({ xuPrice: Number(e.target.value) })}
                  />
                </label>
              </div>
              <label>
                Bộ sưu tập
                <input
                  value={draft.collection}
                  maxLength={80}
                  onChange={(e) => patch({ collection: e.target.value })}
                />
              </label>
              <label>
                Mô tả
                <textarea
                  value={draft.description}
                  maxLength={1000}
                  rows={3}
                  onChange={(e) => patch({ description: e.target.value })}
                />
              </label>
              {['MOVE_EFFECT', 'CAPTURE_EFFECT', 'BOARD', 'BOARD_FRAME', 'PLAYER_FRAME'].includes(
                draft.category
              ) && (
                <label>
                  Phong cách
                  <select
                    value={draft.theme.preset || 'classic'}
                    onChange={(e) => patchTheme({ preset: e.target.value as SkinTheme['preset'] })}
                  >
                    <option value="classic">Cổ điển</option>
                    <option value="sakura">Hoa anh đào</option>
                    <option value="ember">Tàn lửa</option>
                    <option value="aurora">Cực quang</option>
                  </select>
                </label>
              )}
              {draft.category === 'SOUND' && (
                <label>
                  Bộ âm thanh
                  <select
                    value={draft.theme.sound || 'classic'}
                    onChange={(e) => patchTheme({ sound: e.target.value as SkinTheme['sound'] })}
                  >
                    <option value="classic">Cổ điển</option>
                    <option value="bamboo">Trúc</option>
                    <option value="soft">Êm dịu</option>
                    <option value="crystal">Pha lê</option>
                  </select>
                </label>
              )}
              {draft.category === 'CAPTURE_EFFECT' && (
                <>
                  <label>
                    Hiệu ứng ăn quân
                    <select
                      value={
                        draft.theme.captureEffect ??
                        (draft.theme.preset === 'sakura' ? 'sakura-blossom' : 'classic')
                      }
                      onChange={(e) =>
                        patchTheme({ captureEffect: e.target.value as SkinTheme['captureEffect'] })
                      }
                    >
                      {CAPTURE_EFFECTS.map((effect) => (
                        <option key={effect.id} value={effect.id}>
                          {effect.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Hiệu ứng kết liễu
                    <select
                      value={
                        draft.theme.finisherEffect ??
                        (draft.theme.preset === 'sakura' ? 'sakura-moonfall' : 'classic')
                      }
                      onChange={(e) =>
                        patchTheme({
                          finisherEffect: e.target.value as SkinTheme['finisherEffect']
                        })
                      }
                    >
                      {FINISHER_EFFECTS.map((effect) => (
                        <option key={effect.id} value={effect.id}>
                          {effect.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Mật độ cánh hoa
                    <input
                      type="range"
                      min="0.5"
                      max="1.5"
                      step="0.1"
                      value={draft.theme.effectIntensity ?? 1}
                      onChange={(e) => patchTheme({ effectIntensity: Number(e.target.value) })}
                    />
                  </label>
                </>
              )}
              {['CAPTURE_EFFECT', 'BOARD'].includes(draft.category) && (
                <>
                  <label>
                    Kiểu thông báo
                    <select
                      value={
                        draft.theme.announcementStyle ??
                        (draft.theme.preset === 'sakura' ? 'sakura-scroll' : 'classic')
                      }
                      onChange={(e) =>
                        patchTheme({
                          announcementStyle: e.target.value as SkinTheme['announcementStyle']
                        })
                      }
                    >
                      {ANNOUNCEMENT_STYLES.map((effect) => (
                        <option key={effect.id} value={effect.id}>
                          {effect.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Thời gian thông báo
                    <select
                      value={draft.theme.announcementMs ?? 2800}
                      onChange={(e) => patchTheme({ announcementMs: Number(e.target.value) })}
                    >
                      <option value={2000}>2 giây</option>
                      <option value={2500}>2,5 giây</option>
                      <option value={2800}>2,8 giây</option>
                      <option value={3000}>3 giây</option>
                    </select>
                  </label>
                  <p className="hint">
                    Chiếu tướng luôn giữ đến khi hết chiếu. Hiệu ứng được chọn từ thư viện hỗ trợ
                    của hệ thống.
                  </p>
                </>
              )}
              <div className="admin-color-fields">
                {(draft.category === 'BOARD'
                  ? ['boardLight', 'boardDark', 'accent']
                  : draft.category === 'PIECES'
                    ? ['whiteFill', 'whiteShade', 'blackFill', 'blackShade']
                    : draft.category.includes('FRAME')
                      ? ['frame', 'accent']
                      : []
                ).map((key) => (
                  <label key={key}>
                    {
                      (
                        {
                          boardLight: 'Ô sáng',
                          boardDark: 'Ô tối',
                          accent: 'Điểm nhấn',
                          frame: 'Màu khung',
                          whiteFill: 'Quân trắng',
                          whiteShade: 'Bóng trắng',
                          blackFill: 'Quân đen',
                          blackShade: 'Bóng đen'
                        } as Record<string, string>
                      )[key]
                    }
                    <input
                      type="color"
                      value={(draft.theme as Record<string, string | number | undefined>)[key] ?? '#c9a76a'}
                      onChange={(e) => patchTheme({ [key]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              {(
                [
                  'previewImage',
                  ...(draft.category === 'BOARD'
                    ? ['backgroundImage', 'boardTexture']
                    : draft.category.includes('FRAME')
                      ? ['frameImage']
                      : [])
                ] as Array<'previewImage' | 'backgroundImage' | 'boardTexture' | 'frameImage'>
              ).map((field) => (
                <div className="admin-asset-field" key={field}>
                  <span>
                    {
                      {
                        previewImage: 'Ảnh sản phẩm',
                        frameImage: 'Ảnh khung PNG trong suốt',
                        backgroundImage: 'Ảnh nền không gian',
                        boardTexture: 'Họa tiết chìm trên mặt bàn'
                      }[field]
                    }
                  </span>
                  <label className="admin-upload">
                    <Upload size={16} />
                    Tải ảnh
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={action.busy}
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) void upload(f, field)
                        e.target.value = ''
                      }}
                    />
                  </label>
                  {(field === 'previewImage' ? draft.previewImage : draft.theme[field]) && (
                    <>
                      <code>
                        {field === 'previewImage' ? draft.previewImage : draft.theme[field]}
                      </code>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          field === 'previewImage'
                            ? patch({ previewImage: null })
                            : patchTheme({ [field]: undefined })
                        }
                      >
                        Gỡ ảnh
                      </button>
                    </>
                  )}
                </div>
              ))}
              <div className="admin-checks">
                <label>
                  <input
                    type="checkbox"
                    checked={draft.active}
                    onChange={(e) => patch({ active: e.target.checked })}
                  />
                  Mở bán
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.featured}
                    onChange={(e) => patch({ featured: e.target.checked })}
                  />
                  Nổi bật
                </label>
              </div>
            </div>
            <div className="admin-editor-preview">
              <SkinPreview equipped={preview} />
              <p className="hint">Khung và hiệu ứng được ghép với các phần cùng bộ sưu tập.</p>
              {action.error && (
                <p role="alert" className="field-error">
                  {action.error}
                </p>
              )}
              <div className="admin-editor-actions">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={action.busy}
                  onClick={() => setEditing(null)}
                >
                  Hủy
                </Button>
                <Button busy={action.busy}>Lưu skin</Button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </>
  )
}
