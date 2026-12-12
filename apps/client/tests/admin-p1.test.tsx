import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { AdminUser } from '@multigame/contracts/admin'
import { availableActions, UserRowMenu } from '../src/features/admin/components/AdminUserActions'
import { WordSetEditor, normalizeWord } from '../src/features/admin/components/AdminWordSets'
import { auditActionLabel, reportStatusLabel, roleLabel } from '../src/features/admin/labels'

const user = (over: Partial<AdminUser> = {}): AdminUser => ({
  id: 'u1',
  username: 'player_one',
  displayName: 'Người chơi Một',
  email: null,
  avatarUrl: null,
  role: 'PLAYER',
  isGuest: false,
  online: false,
  bannedUntil: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  managedByEnv: false,
  balance: 0,
  ownedSkins: 0,
  ...over
})
const admin = { id: 'me', role: 'ADMIN' },
  moderator = { id: 'mod', role: 'MODERATOR' }

describe('admin user actions follow the server permission rules', () => {
  it('offers every action to an admin on a registered player', () => {
    expect(availableActions(user(), admin)).toEqual(['profile', 'role', 'revoke', 'ban', 'password'])
  })
  it('limits moderators to locking players', () => {
    expect(availableActions(user(), moderator)).toEqual(['ban'])
    expect(availableActions(user({ role: 'MODERATOR' }), moderator)).toEqual([])
  })
  it('never offers actions on yourself, env-managed accounts, or another admin profile', () => {
    expect(availableActions(user({ id: 'me' }), admin)).toEqual([])
    expect(availableActions(user({ managedByEnv: true }), admin)).toEqual([])
    expect(availableActions(user({ role: 'ADMIN' }), admin)).toEqual(['role', 'revoke'])
    expect(availableActions(user({ isGuest: true }), admin)).toEqual(['profile', 'revoke'])
  })
})

describe('user row menu', () => {
  it('opens from the keyboard, moves with arrows, and closes with Escape back to the trigger', () => {
    const onPick = vi.fn()
    render(
      <MemoryRouter>
        <UserRowMenu user={user()} actor={admin} onPick={onPick} />
      </MemoryRouter>
    )
    const trigger = screen.getByRole('button', { name: 'Thao tác với Người chơi Một' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(trigger)
    const items = screen.getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual([
      'Xem chi tiết',
      'Sửa hồ sơ',
      'Đổi vai trò',
      'Thu hồi phiên',
      'Khóa tài khoản',
      'Đặt lại mật khẩu'
    ])
    expect(items[0]).toHaveFocus()
    fireEvent.keyDown(items[0], { key: 'ArrowDown' })
    expect(items[1]).toHaveFocus()
    fireEvent.keyDown(items[1], { key: 'ArrowUp' })
    fireEvent.keyDown(items[0], { key: 'ArrowUp' })
    expect(items[5]).toHaveFocus()
    fireEvent.click(items[5])
    expect(onPick).toHaveBeenCalledWith('password')
    fireEvent.click(trigger)
    fireEvent.keyDown(screen.getAllByRole('menuitem')[0], { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})

describe('word set editor', () => {
  const words = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix} ${i}`)
  const packs = [
    { key: 'words:dong_vat', value: words('con vật', 20) },
    { key: 'words:do_an', value: words('món ăn', 20) }
  ]
  it('searches, edits and removes single words and keeps a draft per topic when switching', () => {
    const onDirty = vi.fn()
    render(<WordSetEditor packs={packs} onSaved={async () => undefined} onDirtyChange={onDirty} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm trong bộ từ' }), { target: { value: 'vat 1' } })
    // "vat 1" matches "con vật 1" and "con vật 10..19" after removing diacritics.
    expect(screen.getAllByRole('listitem')).toHaveLength(11)
    fireEvent.click(screen.getByRole('button', { name: 'Xóa từ con vật 1' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Sửa từ con vật 10' }), { target: { value: 'con mèo' } })
    expect(screen.getByRole('tab', { name: /dong_vat/ })).toHaveTextContent('19 từ · chưa lưu')
    expect(onDirty).toHaveBeenLastCalledWith(true)
    fireEvent.click(screen.getByRole('tab', { name: /do_an/ }))
    expect(screen.getByRole('tab', { name: /do_an/ })).toHaveTextContent('20 từ')
    fireEvent.click(screen.getByRole('tab', { name: /dong_vat/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm trong bộ từ' }), { target: { value: 'mèo' } })
    expect(screen.getByRole('textbox', { name: 'Sửa từ con mèo' })).toBeInTheDocument()
    // 19 words is below the server minimum, so saving is blocked with an explanation.
    expect(screen.getByRole('button', { name: 'Lưu bộ từ' })).toBeDisabled()
    expect(screen.getByText(/cần ít nhất 20 từ/)).toBeInTheDocument()
  })
  it('skips duplicates after normalising when adding words', () => {
    expect(normalizeWord(' Đá Bóng ')).toBe('da bong')
    render(<WordSetEditor packs={packs} onSaved={async () => undefined} onDirtyChange={() => undefined} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Thêm từ (mỗi dòng một từ)' }), {
      target: { value: 'CON VẬT 1\ncon cá\ncon ca' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào danh sách' }))
    expect(screen.getByRole('tab', { name: /dong_vat/ })).toHaveTextContent('21 từ · chưa lưu')
  })
})

describe('admin labels', () => {
  it('translates known codes and falls back to the raw code', () => {
    expect(roleLabel('MODERATOR')).toBe('Điều hành viên')
    expect(reportStatusLabel('DISMISSED')).toBe('Đã bỏ qua')
    expect(auditActionLabel('HIDE_CHAT')).toBe('Ẩn tin nhắn')
    expect(auditActionLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW')
  })
})
