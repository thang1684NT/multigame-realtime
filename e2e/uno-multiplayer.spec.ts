import { expect, test, type Page } from '@playwright/test'
import { createRoom, joinRoom } from './helpers'

// Four continuous recordings can outlast the test during teardown. Keep action traces and failure screenshots.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false, screenshots: false }, screenshot: 'only-on-failure' })

const hand = (page: Page) => page.getByRole('group', { name: 'Tay bài của bạn' })
const cards = (page: Page) => hand(page).getByRole('button')
const draw = (page: Page) => page.getByRole('button', { name: 'Rút bài', exact: true })
const pass = (page: Page) => page.getByRole('button', { name: 'Bỏ lượt', exact: true })
const faces = (page: Page) => hand(page).locator('img').evaluateAll(images => images.map(image => image.getAttribute('src')))

async function checkMobile(page: Page) {
  await expect(hand(page)).toBeInViewport()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}

async function openChat(page: Page) {
  await page.getByRole('button', { name: 'Hiện bảng tin bàn chơi' }).click()
  await page.getByRole('tab', { name: /Trò chuyện/ }).click()
  return page.getByRole('tabpanel', { name: /Trò chuyện/ })
}

test('MỘT! three players draw, pass, play and reconnect with live spectator and chat at 375px', async ({ page, browser }) => {
  test.setTimeout(90000)
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  try {
    const [second, third, viewer] = await Promise.all(contexts.map(context => context.newPage()))
    const seats = new Map([['An Mot', page], ['Binh Mot', second], ['Chi Mot', third]])
    const players = [...seats.values()]
    const everyone = [...players, viewer]
    const errors: string[] = []
    for (const client of everyone) client.on('pageerror', error => errors.push(error.message))

    const code = await createRoom(page, 'MỘT!', 'An Mot', 'Ban ba nguoi')
    // Load the spectator's join form before the first player's clock starts.
    await Promise.all([joinRoom(second, code, 'Binh Mot'), viewer.goto(`/rooms/${code}?spectate=1`)])
    await joinRoom(third, code, 'Chi Mot')
    await expect(viewer.getByLabel('Vào xem với vai trò khán giả')).toBeChecked()
    await viewer.getByLabel('Tên chơi của bạn').fill('Dung Mot')
    await expect(page.getByLabel('Người chơi trong phòng').locator('li:not(.is-empty)')).toHaveCount(3)
    await page.getByRole('button', { name: /^Bắt đầu/ }).click()
    await expect(page.getByLabel('Bàn chơi MỘT!')).toBeVisible()
    await viewer.getByRole('button', { name: 'Vào phòng', exact: true }).click()
    await expect(viewer.getByText('Đang xem bàn', { exact: true })).toBeVisible()
    await expect(viewer.locator('.uno-seat-backs')).toHaveCount(3)
    await expect(hand(viewer)).toHaveCount(0)
    await expect(viewer.getByRole('button', { name: /^Rút bài,/ })).toBeDisabled()

    await Promise.all([...seats].map(async ([name, player]) => {
      await expect(cards(player)).toHaveCount(7)
      await expect(player.locator('.uno-seat')).toHaveCount(2)
      await expect(player.locator('.uno-countdown')).toHaveCount(0, { timeout: 10000 })
      await expect(player.locator('.uno-now-name')).toHaveText(name)
    }))
    const current = viewer.locator('.uno-seat[aria-current=true] .uno-seat-name')
    await expect(current).toBeVisible({ timeout: 10000 })
    const first = seats.get(await current.innerText())!
    await first.setViewportSize({ width: 375, height: 812 })
    await checkMobile(first)

    // Two draw/pass turns give all three players a move before a skip or reverse can occur.
    // If nobody has a match, keep drawing until a playable card appears.
    const initialPile = 108 - players.length * 7 - 1
    const moved = new Set<Page>()
    for (let turn = 0; ; turn++) {
      const name = await current.innerText()
      const actor = seats.get(name)!
      moved.add(actor)
      if (turn === 2) expect(moved.size).toBe(players.length)
      const publicCount = viewer.locator('.uno-seat')
        .filter({ has: viewer.getByTitle(name, { exact: true }) }).locator('.uno-seat-count b')
      await expect(draw(actor)).toBeEnabled()
      await expect(pass(actor)).toBeDisabled()
      for (const other of players.filter(player => player !== actor)) await expect(draw(other)).toBeDisabled()
      const playable = hand(actor).getByRole('button', { disabled: false })
      let count = await cards(actor).count()
      if (turn < 2 || !await playable.count()) {
        expect(turn).toBeLessThan(initialPile)
        await draw(actor).click()
        count++
        await expect(cards(actor)).toHaveCount(count)
        await expect(publicCount).toHaveText(String(count))
        await expect(viewer.locator('.uno-pile-count')).toHaveText(String(initialPile - turn - 1))
        await expect(draw(actor)).toBeDisabled()
        await expect(pass(actor)).toBeEnabled()
        await expect(hand(actor).getByText('Vừa rút')).toBeVisible()
        if (turn === 0) await checkMobile(first)
        await expect(playable.filter({ hasNotText: 'Vừa rút' })).toHaveCount(0)
        if (turn < 2 || !await playable.count()) {
          await pass(actor).click()
          await expect(current).not.toHaveText(name)
          continue
        }
      }

      const card = playable.first()
      const label = (await card.getAttribute('aria-label'))!
      await card.click()
      if (label.startsWith('Lá đặc biệt')) {
        await actor.getByRole('button', { name: 'Chọn màu Đỏ' }).click()
        await expect(viewer.locator('.uno-colour-chip')).toHaveText('Đỏ')
      }
      await expect(cards(actor)).toHaveCount(count - 1)
      await expect(publicCount).toHaveText(String(count - 1))
      await expect(current).not.toHaveText(name)
      await Promise.all(everyone.map(async client => {
        await expect(client.locator('.uno-discard-card img')).toHaveAttribute('alt', label)
        await expect(client.locator('.uno-last-action')).toContainText(`đánh ${label}`)
      }))
      await expect(hand(viewer)).toHaveCount(0)

      // Reload the player who just played, so a disconnect cannot skip the active turn.
      const before = await faces(actor)
      await actor.reload()
      await expect(actor.getByTestId('active-room-code')).toHaveText(code)
      await expect(actor.locator('.uno-now-name')).toHaveText(name)
      await expect.poll(() => faces(actor)).toEqual(before)
      await expect(actor.locator('.uno-discard-card img')).toHaveAttribute('alt', label)
      await expect(viewer.locator('.uno-seat:not(.is-offline)')).toHaveCount(3)
      break
    }

    const [sender, receiver] = await Promise.all([openChat(first), openChat(viewer)])
    const message = 'Cả bàn thấy lá vừa đánh chưa?'
    await sender.getByLabel('Nội dung tin nhắn').fill(message)
    await sender.getByRole('button', { name: 'Gửi', exact: true }).click()
    await expect(receiver.getByText(message, { exact: true })).toBeVisible()
    await checkMobile(first)
    expect(errors).toEqual([])
    // Casual tables with three players do not use the two-player Xu stake.
    await expect(viewer.getByLabel(/^Mức cược .* Xu mỗi người$/)).toHaveCount(0)
  } finally {
    for (const context of contexts) await context.close()
  }
})
