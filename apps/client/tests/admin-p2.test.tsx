import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminUser } from '@multigame/contracts/admin'

const platformApi = vi.fn()
vi.mock('../src/services/api', () => ({ platformApi: (...args: unknown[]) => platformApi(...args) }))

import { BulkActionDialog, UserActionDialog } from '../src/features/admin/components/AdminUserActions'
import { ExportButton } from '../src/features/admin/components/AdminShared'
import { useAppStore } from '../src/stores/app.store'
import { auditActionLabel } from '../src/features/admin/labels'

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
const setRole = (role: string) =>
  useAppStore.setState({ account: { id: 'me', role, displayName: 'Me', username: 'me' } as never })

beforeEach(() => platformApi.mockReset())

describe('admin password reset dialog', () => {
  it('requires a reason and shows a generated password once, then closes', async () => {
    platformApi.mockResolvedValue({ ok: true, generatedPassword: 'Mg-generated-secret' })
    const onClose = vi.fn()
    render(<UserActionDialog user={user()} mode="password" onClose={onClose} />)
    expect(screen.getByLabelText('Lý do')).toBeRequired()
    fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Quên mật khẩu' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }))
    const shown = await screen.findByLabelText('Mật khẩu mới')
    expect(shown).toHaveValue('Mg-generated-secret')
    // Empty password field is not sent, so the server generates one.
    expect(platformApi).toHaveBeenCalledWith('/admin/users/u1/password', { reason: 'Quên mật khẩu' }, 'POST')
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Đã lưu, đóng' }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('bulk user actions', () => {
  it('sends the selected ids with days and reason, then lists the per-user result', async () => {
    platformApi.mockResolvedValue({
      succeeded: 1,
      failed: 1,
      results: [
        { id: 'u1', ok: true },
        { id: 'u2', ok: false, code: 'PROTECTED_ROLE', error: 'Không thể khóa tài khoản quản trị.' }
      ]
    })
    const onDone = vi.fn()
    render(
      <BulkActionDialog
        open
        users={[user(), user({ id: 'u2', displayName: 'Người Hai' })]}
        actor={{ id: 'mod', role: 'MODERATOR' }}
        onClose={vi.fn()}
        onDone={onDone}
      />
    )
    expect(screen.queryByRole('option', { name: 'Thu hồi phiên' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Thời hạn'), { target: { value: '30' } })
    fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Spam phòng chờ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng cho 2 người' }))
    const list = await screen.findByRole('list', { name: 'Kết quả từng người dùng' })
    expect(platformApi).toHaveBeenCalledWith('/admin/users-bulk', {
      action: 'ban',
      ids: ['u1', 'u2'],
      reason: 'Spam phòng chờ',
      days: 30
    })
    expect(list).toHaveTextContent('Người chơi Một: xong')
    expect(list).toHaveTextContent('Người Hai: Không thể khóa tài khoản quản trị.')
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(onDone).toHaveBeenCalled()
  })
})

describe('CSV export button', () => {
  it('is hidden from moderators', () => {
    setRole('MODERATOR')
    render(<ExportButton kind="users" params={new URLSearchParams()} />)
    expect(screen.queryByRole('button', { name: /Xuất CSV/ })).not.toBeInTheDocument()
  })

  it('requests the current filters without paging and downloads the file', async () => {
    setRole('ADMIN')
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('id\r\n', {
        status: 200,
        headers: { 'Content-Disposition': 'attachment; filename="multigame-users-2026-12-12.csv"' }
      })
    )
    vi.stubGlobal('fetch', fetchMock)
    const createUrl = vi.fn(() => 'blob:x')
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    render(
      <MemoryRouter>
        <ExportButton kind="users" params={new URLSearchParams({ role: 'PLAYER', page: '3', pageSize: '20' })} />
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: /Xuất CSV/ }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/export/users?role=PLAYER', { credentials: 'include' })
    click.mockRestore()
    vi.unstubAllGlobals()
  })
})

describe('P2 audit labels', () => {
  it('labels the new admin actions in Vietnamese', () => {
    expect(auditActionLabel('ROOM_KICK')).toBe('Mời khỏi phòng')
    expect(auditActionLabel('ROOM_CLOSE')).toBe('Đóng phòng')
    expect(auditActionLabel('USER_PASSWORD_RESET')).toBe('Đặt lại mật khẩu')
    expect(auditActionLabel('EXPORT')).toBe('Xuất CSV')
  })
})
