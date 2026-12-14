import { expect, test } from '@playwright/test'
import { createRoom } from './helpers'

test('room header stays inside the mobile viewport and its account menu is usable', async ({ page }) => {
  await createRoom(page, 'Caro', 'Minh Anh', 'Caro trên điện thoại')
  const banner = page.getByRole('banner')
  const account = banner.getByRole('button', { name: 'Mở menu tài khoản' })
  await expect(banner.getByRole('link', { name: /Ví của bạn/ })).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 812 })
    await expect(banner.getByRole('button', { name: 'Quay lại' })).toBeInViewport({ ratio: 1 })
    await expect(account).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    await account.click()
    await expect(page.getByRole('navigation', { name: 'Tài khoản' })).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')
    await expect(account).toBeFocused()
  }
})
