import { expect, test } from '@playwright/test'

test('MỘT! previews the equipped table assets and flips cards at desktop and phone widths', async ({ page }) => {
  await page.goto('/shop?game=UNO')
  const preview = page.getByRole('region', { name: 'Xem trước bàn MỘT!' })
  await expect(preview).toBeVisible()
  await expect(preview.getByRole('img', { name: 'Mặt sau bộ bài' })).toHaveAttribute('src', /\/skins\/uno\/neon\//)
  await expect.poll(() => preview.locator('img').evaluateAll(images => images.length === 3 && images.every(image => image instanceof HTMLImageElement && image.naturalWidth > 0))).toBe(true)
  await preview.getByRole('button', { name: 'Lật bài' }).click()
  await expect(preview.getByRole('img', { name: 'Lá bài úp' })).toBeVisible()
  await page.setViewportSize({ width: 375, height: 812 })
  await preview.getByRole('button', { name: 'Lật bài' }).click()
  await expect(preview.getByRole('img', { name: 'Lá đỏ 7' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
