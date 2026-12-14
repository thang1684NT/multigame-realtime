import {fireEvent,render,screen} from '@testing-library/react'
import {describe,expect,it,vi} from 'vitest'
import PublicRoomList from '../src/features/lobby/components/PublicRoomList'
import type {PublicRoomSummary} from '@multigame/contracts'
const rooms: PublicRoomSummary[] = [{code:'K7M4P2',name:'Bạn cuối ngày',game:'CARO',playerCount:1,maxPlayers:2,hostNickname:'An',createdAt:'2026-12-11',hasPassword:true},{code:'N3H8Q5',name:'Phòng đã đầy',game:'CHESS',playerCount:2,maxPlayers:2,hostNickname:'Bình',createdAt:'2026-12-11'},{code:'R9T2W6',name:'Phòng đã khóa',game:'CARO',playerCount:1,maxPlayers:2,hostNickname:'Chi',createdAt:'2026-12-11',locked:true}]
describe('Compact lobby room rows',()=>{
 it('shows connection, error and empty states',()=>{
  const {rerender}=render(<PublicRoomList rooms={[]} connected={false} onJoinRoom={vi.fn()}/>);expect(screen.getByRole('status')).toHaveTextContent('Đang kết nối')
  rerender(<PublicRoomList rooms={[]} connected={false} connectionError="Không thể kết nối máy chủ." onJoinRoom={vi.fn()}/>);expect(screen.getByRole('alert')).toHaveTextContent('Không thể kết nối máy chủ.')
  rerender(<PublicRoomList rooms={[]} connected onJoinRoom={vi.fn()}/>);expect(screen.getByText('Chưa có phòng đang mở.')).toBeInTheDocument()
 })
 it('prevents joining locked/full rooms and forwards password requirement with the real code',()=>{
  const join=vi.fn();render(<PublicRoomList rooms={rooms} connected onJoinRoom={join}/>);expect(screen.getByRole('button',{name:'Tham gia phòng Phòng đã đầy'})).toBeDisabled();expect(screen.getByRole('button',{name:'Tham gia phòng Phòng đã khóa'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Tham gia phòng Bạn cuối ngày'}));expect(join).toHaveBeenCalledWith('K7M4P2',true)
 })
 it('keeps player capacity visible alongside the live format and spectator action',()=>{
  const join=vi.fn()
  render(<PublicRoomList rooms={[{...rooms[1],status:'PLAYING',allowSpectators:true,spectatorCount:3,timeSeconds:180,increment:2,turnSeconds:60}]} connected onJoinRoom={join}/>)
  expect(screen.getByText('Blitz')).toBeInTheDocument()
  expect(screen.getByText('2/2')).toBeInTheDocument()
  expect(screen.getByText('Đang chơi · 3 người xem')).toBeInTheDocument()
  expect(screen.queryByText('#N3H8Q5')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Xem trận Phòng đã đầy'}))
  expect(join).toHaveBeenCalledWith('N3H8Q5',undefined,true)
 })
 it('shows a six-seat player stack instead of VS for UNO rooms',()=>{
   const {container}=render(<PublicRoomList rooms={[{code:'U1',name:'Bàn UNO',game:'UNO',playerCount:3,maxPlayers:6,hostNickname:'An',playerPreviews:[{nickname:'An',isHost:true},{nickname:'Bình'},{nickname:'Chi'}],createdAt:'2026-12-11'}]} connected onJoinRoom={vi.fn()}/>)
   expect(container.querySelectorAll('.room-player-stack .room-slot')).toHaveLength(6)
   expect(container.querySelectorAll('.room-slot.is-filled')).toHaveLength(3)
   expect(container.querySelectorAll('.room-slot.is-empty')).toHaveLength(3)
   expect(screen.queryByText('VS')).not.toBeInTheDocument()
  })
 it('shows custom clocks and the hidden Xiangqi variant',()=>{
  render(<PublicRoomList rooms={[
   {...rooms[0],game:'CHESS',timeSeconds:420,increment:3,turnSeconds:45},
   {...rooms[1],game:'XIANGQI',xiangqiVariant:'HIDDEN',timeSeconds:1200,increment:0,turnSeconds:60}
  ]} connected onJoinRoom={vi.fn()}/>)
  expect(screen.getByText('Tùy chỉnh · 7+3 · 45s/lượt')).toBeInTheDocument()
  expect(screen.getByText('Cờ úp · Cờ nhanh')).toBeInTheDocument()
 })
})
