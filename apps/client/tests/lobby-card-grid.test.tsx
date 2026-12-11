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
})
