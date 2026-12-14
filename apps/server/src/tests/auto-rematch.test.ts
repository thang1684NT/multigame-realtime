import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import request from 'supertest'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'

const server = createRealtimeServer(prisma), snapshotKey = 'auto-rematch-' + randomUUID(), clients: Socket[] = []
let platform: Awaited<ReturnType<typeof installPlatform>>, url = ''
const ack = (socket: Socket, event: string, data: unknown) => socket.timeout(10000).emitWithAck(event, data)
beforeAll(async () => { platform = await installPlatform(server.io,server.store,prisma,null,snapshotKey); server.httpServer.listen(0,'127.0.0.1'); await once(server.httpServer,'listening'); const address=server.httpServer.address(); if(!address || typeof address==='string')throw Error('No address');url='http://127.0.0.1:'+address.port })
afterAll(async () => { clients.forEach(socket=>socket.disconnect()); await platform.stop(); await new Promise<void>(resolve=>server.io.close(()=>resolve())); await prisma.runtimeSnapshot.deleteMany({where:{id:snapshotKey}}); await prisma.$disconnect() })
async function guest() { const response=await request(server.app).post('/api/auth/guest');const socket=connect(url,{transports:['websocket'],reconnection:false,extraHeaders:{Cookie:response.headers['set-cookie'][0].split(';')[0]}});clients.push(socket);await once(socket,'connect');return socket }
// Casual PvP rooms must escrow Xu before the first start and again before a rematch.
async function acceptXu(sockets: Socket[], code: string) { for (const socket of sockets) expect((await ack(socket,'room:xu-accept',{code,requestId:randomUUID()})).ok).toBe(true) }
describe('Automatic rematch over real sockets',()=>{
 it.each(['CARO','CHESS'] as const)('starts exactly one new %s match when the second human becomes ready',async game=>{
  const a=await guest(),b=await guest()
  const created=await ack(a,'room:create',{nickname:'An',name:'Auto ready',game,visibility:'PRIVATE'}),code=created.room.code
  expect((await ack(b,'room:join',{nickname:'Bình',code})).ok).toBe(true)
  await acceptXu([a,b],code)
  expect((await ack(a,'game:start',{code})).ok).toBe(true)
  const previous=server.store.getRoom(code)!.matchId!
  expect((await ack(b,'match:resign',{code})).ok).toBe(true)
  expect((await ack(a,'room:ready',{code,ready:true})).ok).toBe(true)
  expect(server.store.getRoom(code)!.matchId).toBe(previous)
  await acceptXu([a,b],code)
  expect((await ack(b,'room:ready',{code,ready:true})).ok).toBe(true)
  const current=server.store.getRoom(code)!
  expect(current.matchId).not.toBe(previous)
  expect(current.caroState?.winner ?? current.chessState?.winner ?? null).toBeNull()
  expect(current.players.every(player=>!player.ready)).toBe(true)
  expect((await prisma.matchRecord.findUniqueOrThrow({where:{id:previous}})).status).toBe('FINISHED')
  const next=current.matchId
  expect((await ack(b,'room:ready',{code,ready:true})).ok).toBe(false)
  expect(current.matchId).toBe(next)
  await ack(a,'room:leave',{});await ack(b,'room:leave',{})
 })
})
