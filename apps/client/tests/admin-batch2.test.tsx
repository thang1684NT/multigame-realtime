import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const platformApi = vi.fn()
vi.mock('../src/services/api', () => ({ platformApi: (...args: unknown[]) => platformApi(...args) }))

import { PlatformNotices } from '../src/components/common/PlatformNotices'
import { BanAppealPanel } from '../src/features/auth/components/BanAppeal'
import { registerStepUpHandler, requestStepUp } from '../src/features/admin/step-up'
import { useAppStore } from '../src/stores/app.store'

beforeEach(() => {
  platformApi.mockReset()
  localStorage.clear()
  registerStepUpHandler(null)
  useAppStore.setState({ socket: null } as never)
})

describe('system announcements banner', () => {
  it('shows announcements and maintenance, updates live from the socket and remembers dismissed ones', async () => {
    const socket = new EventEmitter() as EventEmitter & { off: EventEmitter['off'] }
    useAppStore.setState({ socket } as never)
    platformApi.mockResolvedValue({
      announcements: [{ id: 'n1', text: 'Bảo trì lúc 23h', level: 'WARNING', endsAt: null }],
      maintenance: { enabled: false, message: '' }
    })
    const { unmount } = render(<PlatformNotices />)
    expect(await screen.findByText('Bảo trì lúc 23h')).toBeInTheDocument()
    expect(platformApi).toHaveBeenCalledWith('/notices')
    act(() => {
      socket.emit('platform:notices', {
        announcements: [{ id: 'n1', text: 'Bảo trì lúc 23h', level: 'WARNING', endsAt: null }],
        maintenance: { enabled: true, message: 'Đang bảo trì hệ thống' }
      })
    })
    expect(screen.getByText('Đang bảo trì hệ thống')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ẩn thông báo này' }))
    expect(screen.queryByText('Bảo trì lúc 23h')).toBeNull()
    // Maintenance cannot be dismissed.
    expect(screen.getByText('Đang bảo trì hệ thống')).toBeInTheDocument()
    unmount()
    render(<PlatformNotices />)
    await waitFor(() => expect(platformApi).toHaveBeenCalledTimes(2))
    expect(screen.queryByText('Bảo trì lúc 23h')).toBeNull()
  })

  it('renders announcement text as plain text', async () => {
    platformApi.mockResolvedValue({
      announcements: [{ id: 'x', text: '<img src=x onerror=alert(1)>', level: 'INFO', endsAt: null }],
      maintenance: { enabled: false, message: '' }
    })
    const { container } = render(<PlatformNotices />)
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
  })
})

describe('ban appeal on login', () => {
  const info = { bannedUntil: '2026-12-20T00:00:00.000Z', reason: 'Spam', appeal: null, appealsAvailable: true }
  it('sends one appeal with the credentials used to sign in', async () => {
    platformApi.mockResolvedValue({ status: 'PENDING' })
    render(<BanAppealPanel info={info} credentials={{ login: 'binh', password: 'secret-pass' }} />)
    expect(screen.getByText(/Lý do: Spam/)).toBeInTheDocument()
    const submit = screen.getByRole('button', { name: 'Gửi kháng cáo' }) as HTMLButtonElement
    fireEvent.change(screen.getByLabelText(/Gửi kháng cáo/), { target: { value: 'ngắn' } })
    expect(submit.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/Gửi kháng cáo/), { target: { value: 'Tôi bị khóa nhầm, xin xem lại giúp.' } })
    fireEvent.click(submit)
    await screen.findByText(/đang chờ quản trị viên/)
    expect(platformApi).toHaveBeenCalledWith('/auth/appeal', {
      login: 'binh',
      password: 'secret-pass',
      text: 'Tôi bị khóa nhầm, xin xem lại giúp.'
    })
    expect(screen.queryByDisplayValue('secret-pass')).toBeNull()
  })

  it('shows the decision instead of the form once the ban was appealed', () => {
    render(
      <BanAppealPanel
        info={{ ...info, appeal: { status: 'REJECTED', note: 'Có bằng chứng' } }}
        credentials={{ login: 'binh', password: 'x' }}
      />
    )
    expect(screen.getByText(/bị từ chối\. Ghi chú: Có bằng chứng/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Gửi kháng cáo' })).toBeNull()
  })
})

describe('password re-entry in the request layer', () => {
  it('asks once on STEP_UP_REQUIRED and repeats the same request', async () => {
    const { http } = await import('../src/lib/axios')
    const calls: string[] = []
    const original = http.defaults.adapter
    http.defaults.adapter = async (config) => {
      calls.push(String(config.url))
      if (calls.length === 1)
        return Promise.reject(
          Object.assign(new Error('403'), {
            config,
            response: { status: 403, data: { code: 'STEP_UP_REQUIRED', error: 'Nhập lại mật khẩu' } }
          })
        )
      return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config }
    }
    try {
      const handler = vi.fn(async () => true)
      registerStepUpHandler(handler)
      const result = await http.post('/admin/users/u1/password', { reason: 'QA' })
      expect(result.data).toEqual({ ok: true })
      expect(calls).toEqual(['/admin/users/u1/password', '/admin/users/u1/password'])
      expect(handler).toHaveBeenCalledTimes(1)
      // A cancelled dialog surfaces the server message instead of retrying.
      calls.length = 0
      registerStepUpHandler(async () => false)
      await expect(http.post('/admin/users/u1/password', {})).rejects.toMatchObject({ code: 'STEP_UP_REQUIRED' })
      expect(calls).toHaveLength(1)
    } finally {
      http.defaults.adapter = original
    }
  })
})

describe('password re-entry', () => {
  it('fails closed without a dialog and shares one dialog between simultaneous requests', async () => {
    expect(await requestStepUp()).toBe(false)
    let resolve: (ok: boolean) => void = () => {}
    const handler = vi.fn(() => new Promise<boolean>((r) => (resolve = r)))
    registerStepUpHandler(handler)
    const a = requestStepUp(),
      b = requestStepUp()
    resolve(true)
    expect(await Promise.all([a, b])).toEqual([true, true])
    expect(handler).toHaveBeenCalledTimes(1)
  })
})
