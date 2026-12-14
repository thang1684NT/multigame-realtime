import { useEffect, useMemo, useState } from 'react'
import { Plus, Save, Search, X } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/feedback/Feedback'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'

type Pack = { key: string; value: unknown }
const MIN = 20,
  MAX = 500
/** Same normalisation as the server's duplicate check (case, diacritics, đ). */
export const normalizeWord = (w: string) =>
  w
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
const asWords = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])
const same = (a: string[], b: string[]) => a.length === b.length && a.every((w, i) => w === b[i])

/**
 * Edits custom Pictionary word sets. Each topic keeps its own unsaved draft, so switching topics
 * never discards work; the page-level dirty flag stays on while any draft differs from the server.
 */
export function WordSetEditor({
  packs,
  onSaved,
  onDirtyChange
}: {
  packs: Pack[]
  onSaved: () => Promise<unknown>
  onDirtyChange: (dirty: boolean) => void
}) {
  const action = useAction(),
    [selected, setSelected] = useState(packs[0]?.key.slice(6) ?? ''),
    [drafts, setDrafts] = useState<Record<string, string[]>>({}),
    [newKey, setNewKey] = useState(''),
    [search, setSearch] = useState(''),
    [incoming, setIncoming] = useState('')
  const saved = (key: string) => asWords(packs.find((p) => p.key === 'words:' + key)?.value)
  const current = drafts[selected] ?? saved(selected)
  const dirtyKeys = Object.keys(drafts).filter((k) => !same(drafts[k], saved(k)))
  useEffect(() => onDirtyChange(dirtyKeys.length > 0), [dirtyKeys.length, onDirtyChange])
  const update = (list: string[]) => setDrafts((d) => ({ ...d, [selected]: list }))
  const duplicates = useMemo(() => {
    const seen = new Map<string, number>(),
      dup = new Set<number>()
    current.forEach((w, i) => {
      const n = normalizeWord(w)
      if (seen.has(n)) {
        dup.add(i)
        dup.add(seen.get(n)!)
      } else seen.set(n, i)
    })
    return dup
  }, [current])
  const invalid = current.filter((w) => w.trim().length < 2 || w.trim().length > 60).length
  const visible = current
    .map((word, index) => ({ word, index }))
    .filter(({ word }) => !search || normalizeWord(word).includes(normalizeWord(search)))
  const knownKeys = [...new Set([...packs.map((p) => p.key.slice(6)), ...Object.keys(drafts)])]
  const problems = [
    current.length < MIN && `cần ít nhất ${MIN} từ`,
    current.length > MAX && `tối đa ${MAX} từ`,
    duplicates.size > 0 && `${duplicates.size} từ bị trùng sau khi bỏ dấu`,
    invalid > 0 && `${invalid} từ có độ dài không hợp lệ (2–60 ký tự)`
  ].filter(Boolean)
  return (
    <>
      <div className="admin-section-heading">
        <h2>Chủ đề tùy chỉnh ({packs.length})</h2>
      </div>
      <form
        className="admin-toolbar admin-inline-form"
        aria-label="Tạo chủ đề mới"
        onSubmit={(e) => {
          e.preventDefault()
          const key = newKey.trim()
          if (!key) return
          if (!drafts[key] && !packs.some((p) => p.key === 'words:' + key)) setDrafts((d) => ({ ...d, [key]: [] }))
          setSelected(key)
          setNewKey('')
          setSearch('')
        }}
      >
        <label>
          Mã chủ đề mới
          <input
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            pattern="[a-z0-9_]{3,40}"
            placeholder="chu_de_moi"
          />
        </label>
        <Button variant="secondary" disabled={!newKey.trim()}>
          <Plus size={15} />
          Tạo chủ đề
        </Button>
      </form>
      <div className="admin-pack-list" role="tablist" aria-label="Chủ đề">
        {knownKeys.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={selected === key}
            className={selected === key ? 'active' : ''}
            onClick={() => {
              setSelected(key)
              setSearch('')
            }}
          >
            <strong>{key}</strong>
            <small>
              {(drafts[key] ?? saved(key)).length} từ{dirtyKeys.includes(key) && ' · chưa lưu'}
            </small>
          </button>
        ))}
      </div>
      {!selected ? (
        <EmptyState title="Chưa có chủ đề" description="Tạo một chủ đề mới để bắt đầu thêm từ." />
      ) : (
        <div className="admin-form" aria-label={'Bộ từ ' + selected}>
          <label className="admin-search">
            <Search size={16} />
            <input
              aria-label="Tìm trong bộ từ"
              placeholder="Tìm từ trong chủ đề…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          {visible.length ? (
            <ul className="admin-word-list" aria-label="Danh sách từ">
              {visible.map(({ word, index }) => (
                <li className="admin-word-chip" key={index}>
                  <label>
                    <span className="admin-word-index" aria-hidden="true">
                      {index + 1}
                    </span>
                    <input
                      aria-label={'Sửa từ ' + word}
                      aria-invalid={duplicates.has(index) || word.trim().length < 2}
                      value={word}
                      maxLength={60}
                      onChange={(e) => update(current.map((w, i) => (i === index ? e.target.value : w)))}
                    />
                  </label>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={'Xóa từ ' + word}
                    onClick={() => update(current.filter((_, i) => i !== index))}
                  >
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">{search ? 'Không có từ khớp tìm kiếm.' : 'Chủ đề chưa có từ nào.'}</p>
          )}
          <label>
            Thêm từ (mỗi dòng một từ)
            <textarea value={incoming} onChange={(e) => setIncoming(e.target.value)} rows={3} />
          </label>
          <Button
            type="button"
            variant="secondary"
            disabled={!incoming.trim()}
            onClick={() => {
              const have = new Set(current.map(normalizeWord))
              const added: string[] = []
              let skipped = 0
              for (const raw of incoming.split(/\r?\n/)) {
                const w = raw.trim()
                if (!w) continue
                if (have.has(normalizeWord(w))) skipped++
                else {
                  have.add(normalizeWord(w))
                  added.push(w)
                }
              }
              update([...current, ...added])
              setIncoming('')
              toast(`Đã thêm ${added.length} từ` + (skipped ? `, bỏ qua ${skipped} từ trùng.` : '.'))
            }}
          >
            <Plus size={15} />
            Thêm vào danh sách
          </Button>
          <p className="hint" aria-live="polite">
            {current.length} từ · Từ {MIN} đến {MAX} từ, không trùng sau khi bỏ dấu.
            {problems.length > 0 && ' Cần sửa: ' + problems.join(', ') + '.'}
          </p>
          {action.error && (
            <p role="alert" className="field-error">
              {action.error}
            </p>
          )}
          <div className="admin-editor-actions">
            {drafts[selected] && dirtyKeys.includes(selected) && (
              <Button
                type="button"
                variant="secondary"
                disabled={action.busy}
                onClick={() =>
                  setDrafts((d) => {
                    const next = { ...d }
                    delete next[selected]
                    return next
                  })
                }
              >
                Hoàn tác thay đổi
              </Button>
            )}
            <Button
              type="button"
              busy={action.busy}
              disabled={problems.length > 0 || !dirtyKeys.includes(selected)}
              onClick={() =>
                void action.run(async () => {
                  await platformApi('/admin/words', { key: selected, words: current.map((w) => w.trim()) })
                  await onSaved()
                  setDrafts((d) => {
                    const next = { ...d }
                    delete next[selected]
                    return next
                  })
                  toast('Đã lưu bộ từ ' + selected + '.')
                })
              }
            >
              <Save size={15} />
              Lưu bộ từ
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
