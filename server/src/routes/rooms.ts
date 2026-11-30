import { Game, Visibility, type PrismaClient } from '@prisma/client'
import { Router, type RequestHandler } from 'express'
import { z } from 'zod'

const roomInput = z.strictObject({
  name: z.string().trim().min(1, 'Nhập tên phòng.').max(80, 'Tên phòng tối đa 80 ký tự.'),
  game: z.enum(Game, { error: 'Chọn Caro hoặc vẽ đoán chữ.' }),
  visibility: z.enum(Visibility, { error: 'Chọn công khai hoặc riêng tư.' }),
})

type RoomInput = z.infer<typeof roomInput>

const readRoomInput: RequestHandler<{ id?: string }, unknown, unknown, unknown, { room: RoomInput }> = (
  request, response, next,
) => {
  const result = roomInput.safeParse(request.body)
  if (!result.success) {
    response.status(400).json({ error: result.error.issues[0].message })
    return
  }
  response.locals.room = result.data
  next()
}

export function createRoomsRouter(prisma: PrismaClient) {
  const router = Router()

  router.get('/', async (_request, response) => {
    const rooms = await prisma.room.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })
    response.json(rooms)
  })

  router.get('/:id', async (request, response) => {
    const room = await prisma.room.findUnique({ where: { id: request.params.id } })
    if (!room) {
      response.status(404).json({ error: 'Không tìm thấy phòng.' })
      return
    }
    response.json(room)
  })

  router.post('/', readRoomInput, async (_request, response) => {
    const room = await prisma.room.create({ data: response.locals.room as RoomInput })
    response.status(201).json(room)
  })

  router.put('/:id', readRoomInput, async (request, response) => {
    const room = await prisma.room.update({
      where: { id: request.params.id },
      data: response.locals.room as RoomInput,
    })
    response.json(room)
  })

  router.delete('/:id', async (request, response) => {
    await prisma.room.delete({ where: { id: request.params.id } })
    response.status(204).end()
  })

  return router
}
