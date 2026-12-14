import type { Server } from 'socket.io'
import { readToken, type Accounts } from '../modules/auth/services/auth.service.js'
export function installSocketAuthentication(io: Server, accounts: Accounts) {
  io.use(async (socket, next) => {
    try {
      const token = readToken(socket.request.headers) ?? socket.handshake.auth?.token
      const session = await accounts.session(typeof token === 'string' ? token : undefined, { cached: false })
      if (!session) {
        next(new Error('Phiên không hợp lệ.'))
        return
      }
      socket.data.platform = true
      socket.data.session = session
      socket.data.token = token
      next()
    } catch {
      next(new Error('Không kết nối được phiên.'))
    }
  })
}
