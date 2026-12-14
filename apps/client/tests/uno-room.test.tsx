import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActiveRoom } from '@multigame/contracts'
import type { UnoCard, UnoPublicState } from '@multigame/contracts/uno'
import type { Socket } from 'socket.io-client'
import UnoGame from '../src/games/uno'
import { UnoRoom } from '../src/games/uno/UnoRoom'
import { DialogProvider } from '../src/components/ui/DialogProvider'
import { useAppStore } from '../src/stores/app.store'
import { lobbyClient } from '../src/lib/socket'

vi.mock('../src/features/cosmetics/hooks/useCosmetics', () => ({ useInventory: () => ({}) }))

const socket = { id: 'a', connected: true, on: vi.fn(), off: vi.fn() } as unknown as Socket
const casual = { mode: 'CASUAL' as const, locked: false, allowSpectators: true, readyRequired: true, timeSeconds: 30, increment: 0, xuStake: 500, xuAcceptedBy: [] }
const red: UnoCard = { id: 'r', color: 'RED', type: 'NUMBER', value: 7 }
const wild: UnoCard = { id: 'w', color: 'WILD', type: 'WILD', value: null }
const blue: UnoCard = { id: 'b', color: 'BLUE', type: 'NUMBER', value: 1 }
const players = ['a', 'b', 'c', 'd', 'e', 'f'].map(socketId => ({ socketId, nickname: `Bạn ${socketId}`, joinedAt: '', ready: true }))
const room = (state: Partial<UnoPublicState> = {}, extra: Partial<ActiveRoom> = {}): ActiveRoom => ({
  game: 'UNO', name: 'Bàn test', code: 'ABC123', matchId: 'match-a', hostSocketId: 'a', players: players.slice(0, 2),
  maxPlayers: 6, messages: [], createdAt: '', visibility: 'PUBLIC', status: 'PLAYING', caroState: null, pictionaryState: null,
  unoState: {
    status: 'PLAYING', startsAt: Date.now() - 1000, turnSeconds: 30, turnDeadlineAt: Date.now() + 29000,
    hand: [red, wild], seats: (extra.players ?? players.slice(0, 2)).map(player => ({ ...player, connected: true, cardCount: state.hand?.length ?? 2 })),
    currentColor: 'RED', discardTop: { ...red, id: 'top' }, direction: 1, drawPileCount: 14,
    currentSocketId: 'a', drawnCardId: null, unoWindow: null, unoCalledSocketIds: [], winnerSocketId: null,
    placements: null, awardPoints: 0, turnCount: 0, lastAction: null, ...state
  }, ...extra
})

function show(activeRoom: ActiveRoom) {
  useAppStore.setState({ socket, connected: true, room: activeRoom })
  render(<MemoryRouter><DialogProvider><UnoGame /></DialogProvider></MemoryRouter>)
}
const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.setItem('uno-muted', '1')
  vi.spyOn(lobbyClient, 'playUnoAction').mockImplementation(() => new Promise(() => {}))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.removeItem('uno-muted')
  act(() => useAppStore.setState({ room: null, socket: null, connected: false }))
})

describe('Phòng chờ MỘT!', () => {
  it('giữ lịch sử khi thay socket và báo tin mới cả khi số lượng tin không đổi', () => {
    const message = { id: '1', senderSocketId: 'b', nickname: 'Bình', text: 'Chào', sentAt: new Date().toISOString() }
    const active = room({ lastAction: { type: 'play', socketId: 'b', at: Date.now(), chosenColor: 'GREEN', cardId: 'w' }, discardTop: wild }, { messages: [message] })
    useAppStore.setState({ socket, connected: true, room: active })
    const table = (data: ActiveRoom) => <MemoryRouter><DialogProvider><UnoRoom room={data} panel={null} setPanel={() => {}} /></DialogProvider></MemoryRouter>
    const { rerender } = render(table(active))
    fireEvent.click(button('Hiện bảng tin bàn chơi'))
    const log = screen.getByRole('tabpanel', { name: 'Diễn biến' })
    expect(log).toHaveTextContent('Lá đặc biệt đổi màu · chọn Xanh lá')
    rerender(table({ ...active, unoState: { ...active.unoState!, lastAction: { ...active.unoState!.lastAction!, socketId: 'b2' } }, messages: [{ ...message, id: '2', text: 'Đến lượt bạn' }] }))
    expect(within(log).getAllByRole('listitem')).toHaveLength(1)
    const chat = screen.getByRole('tab', { name: /Trò chuyện/ })
    expect(within(chat).getByRole('img', { name: 'Có tin nhắn mới' })).toBeVisible()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Diễn biến' }), { key: 'ArrowRight' })
    expect(chat).toHaveFocus()
    expect(within(chat).queryByRole('img')).toBeNull()
    fireEvent.keyDown(chat, { key: 'Escape' })
    expect(button('Hiện bảng tin bàn chơi')).toHaveFocus()
  })

  it('cho phép chủ bàn bắt đầu dù chưa giữ Xu, chờ người khác khi bật readyRequired', () => {
    const active = room({}, {
      settings: casual, matchId: undefined, unoState: null, status: 'WAITING',
      players: players.slice(0, 2).map(player => ({ ...player, accountId: player.socketId, ready: false }))
    })
    useAppStore.setState({ socket, connected: true, room: active })
    const waiting = () => <MemoryRouter><DialogProvider><UnoRoom room={active} panel={null} setPanel={() => {}} /></DialogProvider></MemoryRouter>
    const { rerender } = render(waiting())
    expect(screen.queryByRole('button', { name: /^Bắt đầu/ })).toBeNull()
    expect(screen.getByText('Chờ 1 người chơi khác sẵn sàng.')).toBeVisible()
    active.players[1].ready = true
    rerender(waiting())
    expect(screen.getByRole('button', { name: /^Bắt đầu/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /^Bắt đầu/ })).toHaveAccessibleDescription(/tự động đặt 500 Xu mỗi bên/)
    fireEvent.click(button('Rời phòng'))
    expect(screen.getByRole('dialog')).toHaveTextContent(/hủy ghế/)
  })
})

describe('Điều khiển MỘT!', () => {
  it('khóa cả hai nút rút và chỉ cho bỏ lượt khi lá vừa rút không hợp', () => {
    show(room())
    fireEvent.click(button('Rút bài'))
    fireEvent.click(button('Rút bài, còn 14 lá trong chồng rút'))
    expect(lobbyClient.playUnoAction).toHaveBeenCalledTimes(1)
    expect(lobbyClient.playUnoAction).toHaveBeenCalledWith(socket, { code: 'ABC123', matchId: 'match-a', action: { type: 'draw' } })
    act(() => useAppStore.setState({ room: room({ hand: [red, wild, blue], drawnCardId: 'b' }) }))
    expect(button('Bỏ lượt')).toBeEnabled()
    expect(screen.getByText(/Lá vừa rút không hợp/)).toBeVisible()
    expect(document.querySelectorAll('.uno-hand-card.is-playable')).toHaveLength(0)
  })

  it('hủy chọn màu khi hết giờ và không mở lại ở lượt mới', () => {
    show(room({ turnDeadlineAt: Date.now() + 310 }))
    fireEvent.click(button('Lá đặc biệt đổi màu'))
    expect(screen.getByRole('dialog', { name: 'Chọn màu tiếp theo' })).toBeVisible()
    act(() => vi.advanceTimersByTime(310))
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => useAppStore.setState({ room: room({ turnCount: 1 }) }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(lobbyClient.playUnoAction).not.toHaveBeenCalled()
  })

  it('đợi đúng ghế trước khi khôi phục tay bài và bỏ qua lỗi muộn từ kết nối cũ', async () => {
    const pending = Promise.withResolvers<UnoPublicState>()
    vi.mocked(lobbyClient.playUnoAction).mockReturnValueOnce(pending.promise)
    show(room())
    fireEvent.click(button('Rút bài'))
    act(() => useAppStore.setState({ connected: false }))
    expect(screen.queryByRole('group', { name: 'Tay bài của bạn' })).toBeNull()
    act(() => useAppStore.setState({ connected: true, socket: { ...socket, id: 'c' } as Socket }))
    expect(screen.getByText(/Đang cập nhật tay bài/)).toBeVisible()
    act(() => useAppStore.setState({ room: room({ currentSocketId: 'c', hand: [blue] }, { players: players.slice(1, 3) }) }))
    await act(async () => pending.reject(new Error('Lỗi cũ')))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(within(screen.getByRole('group', { name: 'Tay bài của bạn' })).getAllByRole('button')).toHaveLength(1)
    expect(button('Rút bài')).toBeEnabled()
  })

  it('cho hô ngay khi nhận trạng thái mới trước phản hồi đánh bài, hết hạn đúng 5 giây', () => {
    show(room())
    fireEvent.click(button('Đỏ 7'))
    act(() => useAppStore.setState({ room: room({ hand: [wild], currentSocketId: 'b', turnCount: 1, unoWindow: { socketId: 'a', expiresAt: Date.now() + 5000 } }) }))
    expect(button('Hô MỘT!')).toBeEnabled()
    act(() => vi.advanceTimersByTime(4999))
    expect(button('Hô MỘT!')).toHaveTextContent('1s')
    act(() => vi.advanceTimersByTime(1))
    expect(button('Hô MỘT!')).toBeDisabled()
  })

  it('khán giả thấy 6 vị trí riêng và không thấy tay bài', () => {
    show(room({ hand: [] }, { players: players.map(player => ({ ...player, socketId: 'other-' + player.socketId })), spectators: [players[0]] }))
    expect(new Set([...document.querySelectorAll('.uno-seat-slot')].map(node => node.className)).size).toBe(6)
    expect(screen.queryByRole('group', { name: 'Tay bài của bạn' })).toBeNull()
    expect(screen.getByText(/Bạn đang xem/)).toBeVisible()
  })
})

describe('Kết quả MỘT!', () => {
  it('báo mức Xu cho ván tiếp theo khi từ ba người còn hai ghế', () => {
    const active = room({ status: 'FINISHED', winnerSocketId: 'a', currentSocketId: null }, {
      settings: casual, players: players.slice(0, 2).map(player => ({ ...player, ready: false }))
    })
    show(active)
    expect(button('Chơi lại ván nữa')).toHaveAccessibleDescription(/500 Xu mỗi bên/)
    act(() => useAppStore.setState({ room: { ...active, players: [...active.players, players[2]] } }))
    expect(screen.queryByText(/500 Xu mỗi bên/)).toBeNull()
  })
  it.each([
    [1, 'CASUAL', false, 'LEFT_ROOM', 'đã rời phòng'],
    [1, 'CASUAL', false, 'DISCONNECT', 'mất kết nối'],
    [3, 'RANKED', false, undefined, 'Cần ít nhất 4 người'],
    [4, 'RANKED', true, undefined, 'tìm trận mới']
  ] as const)('ẩn chơi lại khi còn %i ghế, %s, ghép trận %s, %s', (count, mode, matchmakingManaged, finishReason, expected) => {
    show(room({ status: 'FINISHED', winnerSocketId: 'a', currentSocketId: null }, {
      players: players.slice(0, count), matchmakingManaged, finishReason,
      settings: { mode, locked: false, allowSpectators: true, readyRequired: false, timeSeconds: 30, increment: 0 }
    }))
    expect(screen.getByRole('dialog')).toHaveTextContent(expected)
    expect(screen.queryByRole('button', { name: /chơi lại|Bắt đầu ván mới/i })).toBeNull()
    expect(screen.getByRole('link', { name: 'Về sảnh MỘT!' })).toBeVisible()
  })

  it('chủ bàn vẫn chơi lại được khi đủ người sẵn sàng', () => {
    show(room({ status: 'FINISHED', winnerSocketId: 'a', currentSocketId: null }))
    expect(button('Bắt đầu ván mới')).toBeEnabled()
  })
})
