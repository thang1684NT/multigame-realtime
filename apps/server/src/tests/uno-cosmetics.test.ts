import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { skinCategory } from '../modules/cosmetics/cosmetics.schemas.js'

it('isolates MỘT! appearance and allows resetting every game slot in one request', async () => {
  const name = 'mot' + randomUUID().replaceAll('-', '').slice(0, 10)
  const user = request.agent(app)
  const { body: account } = await user.post('/api/auth/register').send({
    username: name, displayName: name, email: `${name}@example.test`, password: randomUUID()
  }).expect(200)
  try {
    const items = []
    for (const [game, category] of [['CHESS', 'BOARD'], ['UNO', 'UNO_CARDS']]) {
      const skin = await prisma.skinItem.create({ data: { game, category, slug: name + category, name, price: 0, theme: {} } })
      await prisma.ownedSkin.create({ data: { accountId: account.id, skinId: skin.id, paid: 0 } })
      items.push({ category, skinId: skin.id })
    }
    await user.put('/api/cosmetics/loadout').send({ items }).expect(200)
    const view = await user.get(`/api/cosmetics/appearance/${account.id}?game=UNO`).expect(200)
    const { body } = await user.get('/api/cosmetics/inventory?game=UNO').expect(200)
    expect(Object.keys(view.body.equipped)).toEqual(['UNO_CARDS'])
    expect(body.equipped).toEqual(view.body.equipped)
    expect(Object.keys(body.equippedByGame.CHESS)).toEqual(['BOARD'])
    expect(body.items).toHaveLength(1)
    await user.put('/api/cosmetics/loadout').send({ items: skinCategory.options.map(category => ({ category, skinId: null })) }).expect(200)
    expect(await prisma.equippedSkin.count({ where: { accountId: account.id } })).toBe(0)
  } finally {
    await prisma.account.delete({ where: { id: account.id } })
    await prisma.skinItem.deleteMany({ where: { slug: { startsWith: name } } })
  }
})
