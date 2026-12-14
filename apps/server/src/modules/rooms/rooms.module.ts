import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { createRoomsController } from './controllers/rooms.controller.js'
import { registerRoomsRoutes } from './routes/rooms.routes.js'
import { createRoomsService } from './services/rooms.application.service.js'
export function registerRoomsModule(context: HttpContext) {
  registerRoomsRoutes(context.router, createRoomsController(context, createRoomsService(context)))
}
