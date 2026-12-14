import { expect, test } from '@playwright/test'

test('a busy guest endpoint offers a retry and then restores the lobby on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.route('**/api/auth/guest', route => route.fulfill({ status: 429, json: {} }), { times: 1 })
  await page.goto('/')
  const error = page.getByRole('alert').filter({ hasText: 'Quá nhiều yêu cầu' })
  await expect(error).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  await error.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByRole('heading', { name: 'Chọn một ván. Bật cuộc vui.' })).toBeVisible()
  await expect(error).toHaveCount(0)
  await expect(page.locator('.connection-banner')).toHaveCount(0)
})
