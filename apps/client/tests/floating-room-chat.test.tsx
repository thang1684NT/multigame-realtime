import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ActiveRoom, ChatMessage } from '@multigame/contracts'
import { afterEach, expect, it, vi } from 'vitest'
import { DialogProvider } from '../src/components/ui/DialogProvider'
import { FloatingRoomChat } from '../src/features/room/components/FloatingRoomChat'

const message = (id: string, senderSocketId = 'other', kind = 'CHAT'): ChatMessage => ({
  id, senderSocketId, nickname: 'Bình', text: 'Chào bạn ' + id, sentAt: new Date().toISOString(), kind
})
const room = { code: 'CHAT12', messages: [message('old')] } as ActiveRoom
const view = (messages: ChatMessage[]) => <DialogProvider><FloatingRoomChat room={{ ...room, messages }} socket={null} currentSocketId="self" /></DialogProvider>
afterEach(() => vi.useRealTimers())

it('previews new incoming messages briefly, keeps unread count and preserves the message in chat', () => {
  vi.useFakeTimers()
  const { rerender } = render(view(room.messages))
  expect(screen.queryByRole('status')).toBeNull()
  rerender(view([...room.messages, message('new')]))
  expect(screen.getByRole('status')).toHaveTextContent('Chào bạn new')
  act(() => vi.advanceTimersByTime(3000))
  expect(screen.getByRole('status')).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(2000))
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.getByLabelText('1 tin nhắn chưa đọc')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Mở chat phòng', exact: true }))
  const panel = screen.getByRole('region', { name: 'Chat phòng toàn màn hình' })
  expect(within(panel).getByText('Chào bạn new')).toBeInTheDocument()
  expect(screen.queryByLabelText('1 tin nhắn chưa đọc')).toBeNull()
  fireEvent.keyDown(within(panel).getByLabelText('Nội dung tin nhắn'), { key: 'Escape' })
  expect(screen.queryByRole('region', { name: 'Chat phòng toàn màn hình' })).toBeNull()
})

it('ignores existing, system and own messages and refreshes the preview for the newest incoming message', () => {
  vi.useFakeTimers()
  const { rerender } = render(view(room.messages))
  const ignored = [...room.messages, message('system', 'system', 'SYSTEM'), message('own', 'self')]
  rerender(view(ignored))
  expect(screen.queryByRole('status')).toBeNull()
  const first = [...ignored, message('first')]
  rerender(view(first))
  act(() => vi.advanceTimersByTime(3000))
  rerender(view([...first, message('second')]))
  act(() => vi.advanceTimersByTime(2000))
  expect(screen.getByRole('status')).toHaveTextContent('Chào bạn second')
  expect(screen.getByLabelText('2 tin nhắn chưa đọc')).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(3000))
  expect(screen.queryByRole('status')).toBeNull()
})
