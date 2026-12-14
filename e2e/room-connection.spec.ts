import { expect, test, type Page } from '@playwright/test'
import { createRoom, joinRoom } from './helpers'

async function connection(page: Page) {
  return page.evaluate(async () => {
    const { useAppStore } = await import('/src/stores/app.store.ts')
    const { socket, connected, room } = useAppStore.getState()
    return {
      online: connected && socket?.connected,
      room: room?.code ?? null,
      host: Boolean(socket?.id && room?.hostSocketId === socket.id),
      saved: sessionStorage.getItem('multigame-room-code'),
      load: performance.timeOrigin
    }
  })
}

test('Back and Leave clear the confirmed seat and keep the lobby live in the same document', async ({ page }) => {
  const code = await createRoom(page, 'Caro', 'Minh Anh', 'Phòng thử quay lại')
  const { load } = await connection(page)
  await page.getByRole('button', { name: 'Quay lại', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await expect(page).toHaveURL('/')
  await expect(page.locator('.connection-banner, .resume-banner')).toHaveCount(0)
  expect(await connection(page)).toMatchObject({ online: true, room: null, saved: null, load })
  await page.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên phòng', { exact: true }).fill('Phòng thử rời')
  await dialog.getByRole('button', { name: 'Tạo phòng', exact: true }).click()
  await expect(page.getByTestId('active-room-code')).toBeVisible()
  await expect(page.getByTestId('active-room-code')).not.toHaveText(code)
  await page.getByRole('button', { name: 'Rời phòng', exact: true }).click()
  await expect(page).toHaveURL(/\/games\/chess/)
  expect(await connection(page)).toMatchObject({ online: true, room: null, saved: null, load })
})

test('a stopped socket recovers the seat without F5 when navigating back and forward', async ({ page }) => {
  const code = await createRoom(page, 'Caro', 'Minh Anh', 'Phòng thử kết nối')
  const { load } = await connection(page)
  await page.evaluate(async () => {
    const { useAppStore } = await import('/src/stores/app.store.ts')
    useAppStore.getState().socket!.disconnect()
    history.back()
  })
  await expect(page).toHaveURL('/')
  await expect.poll(() => connection(page), { timeout: 4000 }).toMatchObject({ online: true, host: true, room: code, load })
  await page.goForward()
  await expect(page.getByTestId('active-room-code')).toHaveText(code)
  await expect(page.locator('.connection-banner')).toHaveCount(0)
  await page.getByRole('button', { name: 'Rời phòng', exact: true }).click()
  await expect(page).toHaveURL('/games/caro')
  expect(await connection(page)).toMatchObject({ online: true, room: null, saved: null, load })
})

test('focus reconciles a stale banner and manual retry reclaims the same room', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const code = await createRoom(page, 'Caro', 'Minh Anh', 'Phòng thử lại')
  const { load } = await connection(page)
  const socketId = await page.evaluate(async () => {
    const { useAppStore } = await import('/src/stores/app.store.ts')
    const { socket, set } = useAppStore.getState()
    set({ connected: false })
    window.dispatchEvent(new Event('focus'))
    return socket?.id
  })
  expect(await connection(page)).toMatchObject({ online: true, host: true, room: code, load })
  await page.evaluate(async expected => {
    const { useAppStore } = await import('/src/stores/app.store.ts')
    const { socket } = useAppStore.getState()
    if (socket?.id !== expected) throw new Error('The live connection was replaced')
    // Hold automatic retries while the browser reports offline, but keep the API reachable.
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    socket!.disconnect()
  }, socketId)
  await page.getByRole('button', { name: 'Kết nối lại', exact: true }).click()
  await expect.poll(() => connection(page)).toMatchObject({ online: true, host: true, room: code, load })
  await expect(page.locator('.connection-banner')).toHaveCount(0)
})

test('a transport outage during Back restores the active match without reloading or leaving', async ({ page, browser }) => {
  test.setTimeout(45000)
  const other = await browser.newContext()
  try {
    const code = await createRoom(page, 'Caro', 'Minh Anh', 'Caro mất mạng')
    const { load } = await connection(page)
    const opponent = await other.newPage()
    await joinRoom(opponent, code, 'Hải Nam')
    await page.getByRole('button', { name: /^Bắt đầu caro/ }).click()
    await expect(page.getByRole('grid')).toBeVisible()
    await page.context().setOffline(true)
    await page.evaluate(async () => {
      const { useAppStore } = await import('/src/stores/app.store.ts')
      useAppStore.getState().socket!.io.engine.close()
    })
    await expect(page.locator('.connection-banner')).toHaveCount(1)
    await page.getByRole('button', { name: 'Quay lại', exact: true }).click()
    await expect(page).toHaveURL('/')
    await expect(page.getByRole('button', { name: 'Kết nối lại', exact: true })).toBeVisible()
    await page.context().setOffline(false)
    await expect.poll(() => connection(page), { timeout: 10000 }).toMatchObject({ online: true, host: true, room: code, load })
    await expect(page.locator('.connection-banner')).toHaveCount(0)
    await page.locator('.resume-banner').click()
    await expect(page.getByTestId('active-room-code')).toHaveText(code)
    await page.getByRole('button', { name: 'Ô hàng 1 cột 1', exact: true }).click()
    await expect(opponent.getByRole('button', { name: 'Ô hàng 1 cột 1 (X)', exact: true })).toBeVisible()
  } finally {
    await page.context().setOffline(false)
    await other.close()
  }
})
