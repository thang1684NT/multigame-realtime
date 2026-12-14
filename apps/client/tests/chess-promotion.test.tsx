import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Chess } from 'chess.js'
import type { ChessState } from '@multigame/contracts'
import type { Socket } from 'socket.io-client'
import { afterEach, expect, it, vi } from 'vitest'
import ChessBoard from '../src/games/chess/components/ChessBoard'
import { lobbyClient } from '../src/lib/socket'
import { useChessUiStore } from '../src/games/chess/store/chess-ui.store'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

afterEach(()=>{vi.restoreAllMocks();useChessUiStore.setState({busy:false,error:''})})
it('asks for a promotion piece at the destination and sends the selected knight to the server',async()=>{
 const chess=new Chess('7k/P7/8/8/8/8/8/7K w - - 0 1'), state:ChessState={fen:chess.fen(),pgn:chess.pgn(),moves:[],turn:'w',check:false,winner:null,reason:null,players:{w:{socketId:'a',nickname:'An'},b:{socketId:'b',nickname:'Bình'}},remaining:{w:300000,b:300000},incrementMs:0,lastTick:Date.now(),drawOffer:null}
 const command=vi.spyOn(lobbyClient,'command').mockResolvedValue(undefined),socket={} as Socket
 render(<QueryClientProvider client={new QueryClient()}><ChessBoard socket={socket} code="K7M4P2" state={state} currentSocketId="a" isHost/></QueryClientProvider>)
 fireEvent.click(screen.getByRole('button',{name:'a7 P',exact:true}));fireEvent.click(screen.getByRole('button',{name:'a8',exact:true}))
 expect(screen.getByRole('dialog',{name:'Phong cấp cho tốt'})).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Mã',exact:true}))
 await waitFor(()=>expect(command).toHaveBeenCalledWith(socket,'chess:move',expect.objectContaining({code:'K7M4P2',from:'a7',to:'a8',promotion:'n',clientActionId:expect.any(String)})))
})
