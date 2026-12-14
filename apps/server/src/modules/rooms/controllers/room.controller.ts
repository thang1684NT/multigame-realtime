import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { z } from 'zod'
import { PublicError } from '../../../shared/errors/public.error.js'
import type { RoomTemplateServiceInterface } from '../services/room.service.interface.js'
import { roomIdSchema, roomSchema } from '../validators/room.schema.js'
type Caller = (request: Request) => Promise<string | null>
export function createRoomController(service: RoomTemplateServiceInterface, caller: Caller) {
  const endpoint =
    (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
    async (req, res, next: NextFunction) => {
      try {
        await action(req, res)
      } catch (error) {
        if (error instanceof z.ZodError)
          res.status(400).json({ error: error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.' })
        else if (error instanceof PublicError)
          res.status(error.status).json({ error: error.message, code: error.code })
        else next(error)
      }
    }
  return {
    list: endpoint(async (_req, res) => res.json(await service.list())),
    get: endpoint(async (req, res) =>
      res.json(await service.get(roomIdSchema.parse(req.params.id)))
    ),
    create: endpoint(async (req, res) => {
      const input = roomSchema.parse(req.body)
      res.status(201).json(await service.create(await caller(req), input))
    }),
    update: endpoint(async (req, res) => {
      const id = roomIdSchema.parse(req.params.id),
        input = roomSchema.parse(req.body)
      res.json(await service.update(id, await caller(req), input))
    }),
    remove: endpoint(async (req, res) => {
      const id = roomIdSchema.parse(req.params.id)
      await service.remove(id, await caller(req))
      res.status(204).end()
    })
  }
}
